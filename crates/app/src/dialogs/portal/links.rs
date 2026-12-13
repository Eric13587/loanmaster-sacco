//! A verified email is a registration request, never automatic authority to
//! see money. The operator must approve the exact match. Subsequent syncs
//! require the same journal's opaque binding and the same active person.
use super::cloud::Account;
use loanmaster_core::{Error, Journal, Result, db::model::Member, office, portal};
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Serialize, Deserialize)]
struct Binding {
    id: i64,
    created: String,
    nonce: String,
}
fn key(project: &str, uid: &str) -> String {
    format!("portal.v1.{project}.{uid}")
}

pub fn admin(j: &Journal, operator: &str) -> Result<()> {
    if office::role(j, operator)? != "administrator" || !j.report().integrity_ok {
        return Err(Error::invalid(
            "A configured journal administrator and a healthy journal are required.",
        ));
    }
    Ok(())
}
pub fn unique<'a>(roster: &'a [Member], row: &Account) -> Option<&'a Member> {
    let mut iter = roster
        .iter()
        .filter(|m| !m.email.trim().is_empty() && m.email.trim().eq_ignore_ascii_case(&row.email));
    let found = iter.next()?;
    (found.is_active() && iter.next().is_none()).then_some(found)
}
fn binding(j: &Journal, project: &str, row: &Account) -> Result<Option<Binding>> {
    let stored = j.settings().get(&key(project, &row.uid))?;
    if stored.is_empty() {
        return Ok(None);
    }
    let binding: Binding = serde_json::from_str(&stored)
        .map_err(|_| Error::invalid("Unreadable member link. Review this account."))?;
    Ok((binding.nonce == row.link).then_some(binding))
}
fn snapshot(j: &Journal, id: i64) -> Result<String> {
    let payload = portal::snapshot(j, id)?.to_string();
    if payload.len() > 200_000 {
        return Err(Error::invalid(
            "Statement exceeds the portal size limit. Nothing was truncated.",
        ));
    }
    Ok(payload)
}
pub fn approve(
    j: &Journal,
    operator: &str,
    project: &str,
    accounts: &[Account],
    row: &Account,
    confirmed_id: i64,
) -> Result<Value> {
    j.transaction(|| {
        admin(j, operator)?;
        if row.status == "active" {
            return Err(Error::invalid("Revoke this link before reassigning it."));
        }
        let roster = j.members().all()?;
        let m = unique(&roster, row)
            .filter(|m| m.id == confirmed_id)
            .ok_or_else(|| {
                Error::invalid("No unique active match. Check the journal email and try again.")
            })?;
        for other in accounts.iter().filter(|a| a.status == "active") {
            if other.email.eq_ignore_ascii_case(&row.email)
                || binding(j, project, other)?.is_some_and(|b| b.id == m.id)
            {
                return Err(Error::invalid(
                    "Revoke the previous account for this member first.",
                ));
            }
        }
        let data = snapshot(j, m.id)?;
        let link = Binding {
            id: m.id,
            created: m.created_at.clone(),
            nonce: j
                .conn()
                .query_row("SELECT lower(hex(randomblob(16)))", [], |r| r.get(0))?,
        };
        // This is a local proposal until an exact nonce comes back from Firestore.
        // Interrupted requests can be retried after reloading the remote version.
        j.settings().set(
            &key(project, &row.uid),
            &serde_json::to_string(&link).map_err(|_| Error::invalid("Invalid binding."))?,
        )?;
        Ok(row.write(project, Some((&link.nonce, data))))
    })
}

pub struct Batch {
    pub writes: Vec<Value>,
    pub revoked: usize,
    pub skipped: usize,
}

pub fn prepare(j: &Journal, operator: &str, project: &str, accounts: &[Account]) -> Result<Batch> {
    j.transaction(|| {
        admin(j, operator)?;
        let roster = j.members().all()?;
        let mut batch = Batch {
            writes: vec![],
            revoked: 0,
            skipped: 0,
        };
        for row in accounts.iter().filter(|a| a.status == "active") {
            let Some(link) = binding(j, project, row)? else {
                // E.g. a restored backup or an entirely different journal.
                batch.skipped += 1;
                continue;
            };
            if let Some(m) =
                unique(&roster, row).filter(|m| m.id == link.id && m.created_at == link.created)
            {
                batch
                    .writes
                    .push(row.write(project, Some((&link.nonce, snapshot(j, m.id)?))));
            } else {
                // A departure, deleted member, changed or now-ambiguous address
                // revokes the existing snapshot. Never substitute another member.
                batch.writes.push(row.write(project, None));
                batch.revoked += 1;
            }
        }
        Ok(batch)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use loanmaster_core::db::members::MemberDetails;

    #[test]
    fn approval_needs_admin_and_unique_active_identity_then_pins_the_link() {
        let j = Journal::open_in_memory().unwrap();
        let person = MemberDetails {
            name: "Member".into(),
            email: "Ann@Example.invalid".into(),
            ..Default::default()
        };
        let id = j.members().add(&person).unwrap();
        let mut row = Account {
            email: "ann@example.invalid".into(),
            uid: "one".into(),
            status: "pending".into(),
            link: String::new(),
            updated: "2026-01-01T00:00:00Z".into(),
        };
        let project = "demo-loanmaster";
        assert!(approve(&j, "admin", project, &[], &row, id).is_err());
        office::set_role(&j, "admin", "admin", "administrator").unwrap();
        assert!(approve(&j, "viewer", project, &[], &row, id).is_err());
        assert!(approve(&j, "admin", project, &[], &row, id + 1).is_err());
        let payload = approve(&j, "admin", project, &[], &row, id).unwrap();
        assert_eq!(payload["currentDocument"]["updateTime"], row.updated);
        row.link = payload["update"]["fields"]["link"]["stringValue"]
            .as_str()
            .unwrap()
            .into();
        row.status = "active".into();
        let rows = std::slice::from_ref(&row);
        assert_eq!(
            prepare(&j, "admin", "other-project", rows).unwrap().skipped,
            1
        );
        let valid = prepare(&j, "admin", project, rows).unwrap();
        assert_eq!(valid.revoked, 0);
        assert_eq!(valid.writes[0], payload);
        let mut next = row.clone();
        next.uid = "two".into();
        next.status = "pending".into();
        assert!(approve(&j, "admin", project, rows, &next, id).is_err());
        let new_id = j.members().add(&person).unwrap();
        assert!(unique(&j.members().all().unwrap(), &row).is_none());
        assert_eq!(prepare(&j, "admin", project, rows).unwrap().revoked, 1);
        j.members()
            .update(
                id,
                &MemberDetails {
                    name: "Member".into(),
                    email: "changed@example.invalid".into(),
                    ..Default::default()
                },
            )
            .unwrap();
        assert_eq!(
            unique(&j.members().all().unwrap(), &row).unwrap().id,
            new_id
        );
        let batch = prepare(&j, "admin", project, rows).unwrap();
        assert_eq!(batch.revoked, 1);
        let fields = &batch.writes[0]["update"]["fields"];
        assert!(fields.get("snapshot").is_none());
        assert!(fields.get("link").is_none());
        assert_eq!(fields["status"]["stringValue"], "revoked");
    }
}
