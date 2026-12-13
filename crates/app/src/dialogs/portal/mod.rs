//! Explicit publishing from Tools. No connection on startup, no change to
//! posting or to journal schema, and no background work borrowing SQLite.
mod cloud;
mod links;

use cloud::{Account, Config, Session};
use eframe::egui;
use loanmaster_core::{Error, Journal, Result, office};
use serde_json::Value;
use std::{
    sync::mpsc::{self, Receiver, TryRecvError},
    time::Duration,
};

type Reply = Result<(Session, Vec<Account>, String)>;

enum Confirm {
    Approve(usize, i64, String),
    Revoke(usize),
    Publish(usize, usize, usize),
}

pub struct Portal {
    operator: String,
    config: Config,
    email: String,
    password: String,
    filter: String,
    session: Option<Session>,
    accounts: Vec<Account>,
    confirm: Option<Confirm>,
    message: String,
    busy: Option<Receiver<Reply>>,
}

impl Portal {
    pub fn new() -> Result<Self> {
        Ok(Self {
            operator: office::principal()?,
            config: Config::default(),
            email: String::new(),
            password: String::new(),
            filter: String::new(),
            session: None,
            accounts: vec![],
            confirm: None,
            message: String::new(),
            busy: None,
        })
    }
    fn disconnect(&mut self) {
        self.session = None;
        self.accounts.clear();
        self.password.clear();
        self.filter.clear();
        self.confirm = None;
    }
    fn spawn(&mut self, work: impl FnOnce() -> Reply + Send + 'static) {
        let (tx, rx) = mpsc::channel();
        self.busy = Some(rx);
        self.confirm = None;
        self.message.clear();
        let _ = std::thread::Builder::new()
            .name("portal-publish".into())
            .spawn(move || {
                let _ = tx.send(work());
            });
    }
    fn send(&mut self, session: Session, writes: Vec<Value>) {
        self.spawn(move || {
            let count = writes.len();
            session.publish(writes)?;
            let rows = session.accounts().map_err(|e| {
                Error::invalid(format!(
                    "{count} updates confirmed. Could not refresh the list. {e}"
                ))
            })?;
            let msg = if count == 0 {
                "Account list refreshed.".into()
            } else {
                format!("{count} account updates confirmed.")
            };
            Ok((session, rows, msg))
        });
    }
    fn poll(&mut self, ctx: &egui::Context) {
        if let Some(rx) = &self.busy {
            let answer = match rx.try_recv() {
                Ok(r) => r,
                Err(TryRecvError::Empty) => {
                    ctx.request_repaint_after(Duration::from_millis(150));
                    return;
                }
                Err(TryRecvError::Disconnected) => Err(Error::invalid(
                    "Connection interrupted. Sign in again to check progress.",
                )),
            };
            self.busy = None;
            match answer {
                Ok((session, rows, msg)) => {
                    self.session = Some(session);
                    self.accounts = rows;
                    self.message = msg;
                }
                Err(err) => {
                    self.disconnect();
                    self.message = err.to_string();
                }
            }
        }
        if self.session.as_ref().is_some_and(Session::expired) {
            self.disconnect();
            self.message = "Session expired. Sign in again.".into();
        }
    }
    fn sign_in(&mut self, ui: &mut egui::Ui) {
        ui.label("Sign in with a verified publisher account. This only loads portal registrations. No balances are sent until you confirm a publication.");
        if ui.button("Open Firebase web config…").clicked()
            && let Some(path) = super::files::pick(
                "Choose the association’s Firebase web config",
                &[("Web config", &["json"])],
            )
        {
            match std::fs::read(path)
                .map_err(Error::from)
                .and_then(|b| Config::parse(&b))
            {
                Ok(c) => {
                    self.config = c;
                    self.message.clear();
                }
                Err(e) => {
                    self.config = Config::default();
                    self.message = e.to_string();
                }
            }
        }
        if self.config.project_id.is_empty() {
            ui.label("For a demo without Firebase, open the offline LoanMaster Demo app. Live publishing needs the association’s live.json file.");
            return;
        }
        ui.label(format!("Project   {}", self.config.project_id));
        ui.label("Publisher email");
        ui.text_edit_singleline(&mut self.email);
        ui.label("Password");
        ui.add(egui::TextEdit::singleline(&mut self.password).password(true));
        if ui
            .add_enabled(
                !self.email.trim().is_empty() && !self.password.is_empty(),
                egui::Button::new("Sign in"),
            )
            .clicked()
        {
            let config = self.config.clone();
            let email = self.email.clone();
            let password = std::mem::take(&mut self.password);
            self.spawn(move || {
                let session = Session::sign_in(config, email, password)?;
                let rows = session.accounts()?;
                Ok((
                    session,
                    rows,
                    "Registrations loaded. Verify each new member independently.".into(),
                ))
            });
        }
    }
    fn review(&mut self, ui: &mut egui::Ui, j: &Journal, session: &Session) -> Result<()> {
        let Some(confirm) = self.confirm.as_ref() else {
            return Ok(());
        };
        let text = match confirm {
            Confirm::Approve(i, _, name) => format!(
                "I verified {name} in person or through a trusted contact. Link {} and publish their balances and the last 12 months of entries?",
                self.accounts[*i].email
            ),
            Confirm::Revoke(i) => format!(
                "Remove access and the published statement for {}?",
                self.accounts[*i].email
            ),
            Confirm::Publish(updates, revoke, skip) => format!(
                "Update {updates} approved accounts and revoke {revoke} inactive or mismatched links? {skip} unrecognised links will be skipped. Review skipped accounts separately."
            ),
        };
        ui.separator();
        ui.strong(text);
        let yes = ui.button("Confirm and send").clicked();
        if ui.button("Cancel").clicked() {
            self.confirm = None;
            return Ok(());
        }
        if yes {
            let writes = match confirm {
                Confirm::Approve(i, id, _) => vec![links::approve(
                    j,
                    &self.operator,
                    &session.project,
                    &self.accounts,
                    &self.accounts[*i],
                    *id,
                )?],
                Confirm::Revoke(i) => vec![self.accounts[*i].write(&session.project, None)],
                Confirm::Publish(updates, revoke, skip) => {
                    let batch =
                        links::prepare(j, &self.operator, &session.project, &self.accounts)?;
                    if (*updates + *revoke, *revoke, *skip)
                        != (batch.writes.len(), batch.revoked, batch.skipped)
                    {
                        self.confirm = None;
                        return Err(Error::invalid(
                            "Membership changed. Review the batch again.",
                        ));
                    }
                    batch.writes
                }
            };
            self.send(session.clone(), writes);
        }
        Ok(())
    }
    fn connected(&mut self, ui: &mut egui::Ui, j: &Journal, session: Session) -> Result<()> {
        let project = &session.project;
        ui.label(format!(
            "Project   {project}     •     {} registrations",
            self.accounts.len()
        ));
        if self.confirm.is_some() {
            return self.review(ui, j, &session);
        }
        ui.horizontal(|ui| {
            if ui.button("Reload registrations").clicked() {
                self.send(session.clone(), vec![]);
            }
            if ui.button("Publish all approved…").clicked() {
                match links::prepare(j, &self.operator, project, &self.accounts) {
                    Ok(b) if b.writes.is_empty() => {
                        self.message = format!("No recognised active links. {} skipped.", b.skipped)
                    }
                    Ok(b) => {
                        self.confirm = Some(Confirm::Publish(
                            b.writes.len() - b.revoked,
                            b.revoked,
                            b.skipped,
                        ))
                    }
                    Err(e) => self.message = e.to_string(),
                }
            }
            if ui.button("Sign out").clicked() {
                self.disconnect();
                self.message.clear();
            }
        });
        if self.busy.is_some() || self.session.is_none() {
            return Ok(());
        }
        ui.label("Publishing uses saved entries only. Review new accounts individually. A changed or duplicated email blocks automatic matching.");
        ui.horizontal(|ui| {
            ui.label("Filter by email or status");
            ui.text_edit_singleline(&mut self.filter);
        });
        let query = self.filter.trim().to_lowercase();
        let roster = j.members().all()?;
        egui::ScrollArea::vertical()
            .max_height(325.0)
            .show(ui, |ui| {
                for (i, row) in self.accounts.iter().enumerate() {
                    if !row.email.to_lowercase().contains(&query) && !row.status.contains(&query) {
                        continue;
                    }
                    ui.separator();
                    ui.strong(format!("{}   ·   {}", row.email, row.status));
                    ui.small(format!(
                        "Firebase UID   {}     •     {}",
                        row.uid, row.updated
                    ));
                    ui.horizontal_wrapped(|ui| {
                        if row.status != "active" {
                            if let Some(person) = links::unique(&roster, row) {
                                let label = format!("{} (PF {})", person.name, person.pf_no);
                                ui.label(&label);
                                if ui.button("Approve link…").clicked() {
                                    self.confirm = Some(Confirm::Approve(i, person.id, label));
                                }
                            } else {
                                ui.label("Needs one active, unique email match in the journal.");
                            }
                        }
                        if row.status != "revoked" && ui.button("Revoke…").clicked() {
                            self.confirm = Some(Confirm::Revoke(i));
                        }
                    });
                }
            });
        Ok(())
    }

    pub fn show(&mut self, ctx: &egui::Context, j: &Journal) -> bool {
        self.poll(ctx);
        let mut open = true;
        let mut window = egui::Window::new("Member portal")
            .default_width(575.0)
            .resizable(true);
        if self.busy.is_none() {
            window = window.open(&mut open);
        }
        window.show(ctx, |ui| {
            if let Err(e) = links::admin(j, &self.operator) {
                self.disconnect();
                ui.label(e.to_string());
                ui.label("Manage operator access in Operations → Payroll and month-end close.");
            } else if self.busy.is_some() {
                ui.horizontal(|ui| {
                    ui.spinner();
                    ui.label("Contacting Firebase…");
                });
            } else if let Some(session) = self.session.clone() {
                if let Err(e) = self.connected(ui, j, session) {
                    self.message = e.to_string();
                }
            } else {
                self.sign_in(ui);
            }
            if !self.message.is_empty() {
                ui.separator();
                ui.label(&self.message);
            }
        });
        open
    }
}
