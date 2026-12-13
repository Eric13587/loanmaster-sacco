//! Fixed Firebase REST endpoints. The office signs in as a regular verified
//! Firebase user, so Firestore rules protect both the phone and the desktop.
use loanmaster_core::{Error, Result};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    io::Write,
    process::{Command, Stdio},
    time::Instant,
};

#[derive(Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct Config {
    pub project_id: String,
    api_key: String,
}
impl Config {
    pub fn parse(bytes: &[u8]) -> Result<Self> {
        let bad = || {
            Error::invalid("Use a Firebase web configuration containing only projectId and apiKey.")
        };
        let c: Self = serde_json::from_slice(bytes).map_err(|_| bad())?;
        let p = c.project_id.as_bytes();
        if !(6..=30).contains(&p.len())
            || !p[0].is_ascii_lowercase()
            || p.last() == Some(&b'-')
            || !p
                .iter()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || *b == b'-')
            || !c.api_key.starts_with("AIza")
            || c.api_key.len() != 39
            || !identifier(&c.api_key)
        {
            return Err(bad());
        }
        Ok(c)
    }
}

#[derive(Clone)]
pub(super) struct Session {
    pub project: String,
    token: String,
    started: Instant,
}
#[derive(Clone)]
pub(super) struct Account {
    pub uid: String,
    pub email: String,
    pub status: String,
    pub link: String,
    pub updated: String,
}

fn identifier(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 128
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
}

fn invalid() -> Error {
    Error::invalid("Unexpected Firebase reply. Reload the account list before trying again.")
}
fn connection() -> Error {
    Error::invalid(
        "Connection failed. Check the network and system curl, then reload the list before retrying.",
    )
}

// Do not put bearer tokens, passwords or financial data in argv, the
// environment, a temporary file or log output. curl parses a quoted
// config value on stdin. JSON-quote the complete body a second time.
fn input(url: &str, token: &str, body: Option<&Value>) -> Result<String> {
    if !token
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'.'))
    {
        return Err(invalid());
    }
    let mut lines = format!(
        "url = {}\nheader = \"Content-Type: application/json\"\n",
        json!(url)
    );
    if !token.is_empty() {
        lines.push_str(&format!("header = \"Authorization: Bearer {token}\"\n"));
    }
    if let Some(data) = body {
        lines.push_str(&format!("data-binary = {}\n", json!(data.to_string())));
    }
    Ok(lines)
}

fn request(url: &str, token: &str, body: Option<&Value>) -> Result<Value> {
    let config = input(url, token, body)?;
    #[cfg(windows)]
    let mut command = {
        use std::os::windows::process::CommandExt;
        let mut c = Command::new(
            std::path::PathBuf::from(std::env::var_os("SystemRoot").ok_or_else(connection)?)
                .join("System32")
                .join("curl.exe"),
        );
        c.creation_flags(0x08000000);
        c
    };
    #[cfg(not(windows))]
    let mut command = Command::new("/usr/bin/curl");
    let mut child = command
        .args([
            "-q",
            "--silent",
            "--proto",
            "=https",
            "--connect-timeout",
            "8",
            "--max-time",
            "30",
            "--max-filesize",
            "5000000",
            "--write-out",
            "\n%{http_code}",
            "--config",
            "-",
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| connection())?;
    let sent = child
        .stdin
        .take()
        .ok_or_else(connection)?
        .write_all(config.as_bytes());
    let response = child.wait_with_output().map_err(|_| connection())?;
    if sent.is_err() || !response.status.success() {
        return Err(connection());
    }
    let out = std::str::from_utf8(&response.stdout).map_err(|_| invalid())?;
    let (content, status) = out.rsplit_once('\n').ok_or_else(invalid)?;
    match status.trim() {
        "200" => serde_json::from_str(content).map_err(|_| invalid()),
        "400" if token.is_empty() => Err(Error::invalid(
            "Check your sign-in and Firebase web configuration.",
        )),
        "401" | "403" => Err(Error::invalid(
            "Access denied. Verify the publisher email and permissions, then sign in again.",
        )),
        "409" | "400" | "412" => Err(Error::invalid(
            "The data may have changed. Reload and review the account before publishing.",
        )),
        "429" => Err(Error::invalid("Firebase quota reached. Retry later.")),
        _ => Err(connection()),
    }
}

fn encoded(s: &str) -> String {
    let mut result = String::new();
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            result.push(char::from(b));
        } else {
            result.push_str(&format!("%{b:02X}"));
        }
    }
    result
}
impl Session {
    pub fn sign_in(config: Config, email: String, password: String) -> Result<Self> {
        let url = format!(
            "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key={}",
            config.api_key
        );
        let data = request(
            &url,
            "",
            Some(&json!({"email":email.trim(),"password":password,"returnSecureToken":true})),
        )?;
        let token = data["idToken"]
            .as_str()
            .filter(|s| !s.is_empty())
            .ok_or_else(invalid)?
            .to_string();
        Ok(Self {
            project: config.project_id,
            token,
            started: Instant::now(),
        })
    }
    pub fn expired(&self) -> bool {
        self.started.elapsed().as_secs() >= 15 * 60
    }
    fn root(&self) -> String {
        format!("projects/{}/databases/(default)/documents", self.project)
    }
    fn call(&self, suffix: &str, body: Option<&Value>) -> Result<Value> {
        if self.expired() {
            return Err(Error::invalid("Publisher session expired. Sign in again."));
        }
        request(
            &format!(
                "https://firestore.googleapis.com/v1/{}{suffix}",
                self.root()
            ),
            &self.token,
            body,
        )
    }
    pub fn accounts(&self) -> Result<Vec<Account>> {
        let mut rows = vec![];
        let mut cursor = String::new();
        loop {
            let url = format!(
                "/memberViews?pageSize=200&mask.fieldPaths=email&mask.fieldPaths=status&mask.fieldPaths=link{cursor}"
            );
            let page = self.call(&url, None)?;
            if let Some(docs) = page.get("documents") {
                for doc in docs.as_array().ok_or_else(invalid)? {
                    rows.push(Account::decode(doc, &self.root())?);
                }
            }
            let Some(next) = page["nextPageToken"].as_str().filter(|s| !s.is_empty()) else {
                break;
            };
            cursor = format!("&pageToken={}", encoded(next));
        }
        rows.sort_by_key(|a| {
            (
                match a.status.as_str() {
                    "pending" => 0,
                    "active" => 1,
                    _ => 2,
                },
                a.email.to_lowercase(),
            )
        });
        Ok(rows)
    }
    pub fn publish(&self, writes: Vec<Value>) -> Result<()> {
        for (index, group) in writes.chunks(15).enumerate() {
            self.call(":commit", Some(&json!({"writes":group})))
                .map_err(|err| {
                    Error::invalid(format!(
                        "{err} {} of {} updates confirmed. Refresh before retrying.",
                        index * 15,
                        writes.len()
                    ))
                })?;
        }
        Ok(())
    }
}
impl Account {
    fn decode(doc: &Value, root: &str) -> Result<Self> {
        let uid = doc["name"]
            .as_str()
            .and_then(|n| n.strip_prefix(&format!("{root}/memberViews/")))
            .filter(|s| identifier(s))
            .ok_or_else(invalid)?;
        let field = |key: &str| {
            doc["fields"][key]["stringValue"]
                .as_str()
                .ok_or_else(invalid)
        };
        let status = field("status")?;
        let link = match status {
            "active" => field("link")?,
            "revoked" | "pending" => "",
            _ => return Err(invalid()),
        };
        Ok(Self {
            uid: uid.into(),
            email: field("email")?.into(),
            status: status.into(),
            link: link.into(),
            updated: doc["updateTime"].as_str().ok_or_else(invalid)?.into(),
        })
    }
    pub fn write(&self, project: &str, data: Option<(&str, String)>) -> Value {
        let mut fields =
            json!({"email":{"stringValue":self.email},"status":{"stringValue":"revoked"}});
        if let Some((link, snapshot)) = data {
            fields["status"]["stringValue"] = json!("active");
            fields["link"] = json!({"stringValue":link});
            fields["snapshot"] = json!({"stringValue":snapshot});
        }
        // A full replacement removes the balance on revocation. A stale list
        // cannot overwrite a newer publication or undo a concurrent revocation.
        json!({"update":{"name":format!("projects/{project}/databases/(default)/documents/memberViews/{}",self.uid),"fields":fields},
            "currentDocument":{"updateTime":self.updated}})
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn config_and_requests_cannot_inject_curl_directives() {
        let mut obj = json!({"projectId":"kabete-test","apiKey":"AIza".to_owned()+&"a".repeat(35)});
        assert!(Config::parse(obj.to_string().as_bytes()).is_ok());
        obj["projectId"] = json!("bad?key=x");
        assert!(Config::parse(obj.to_string().as_bytes()).is_err());
        let body = json!({"password":"\" \n url = file:/x","name":"O'Neil \\ Test"});
        let options = input("https://example.invalid", "a.b.c", Some(&body)).unwrap();
        assert_eq!(options.lines().count(), 4);
        let quoted = options
            .lines()
            .last()
            .unwrap()
            .strip_prefix("data-binary = ")
            .unwrap();
        assert_eq!(
            serde_json::from_str::<String>(quoted).unwrap(),
            body.to_string()
        );
        assert!(input("https://example.invalid", "a\nx", None).is_err());
        assert_eq!(encoded("x+/="), "x%2B%2F%3D");
    }
}
