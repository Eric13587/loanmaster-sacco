//! Member statements share the same period, content and export rules whether
//! opened directly from a ledger or generated in a batch from Reports.

use std::collections::BTreeSet;
use std::path::PathBuf;

use eframe::egui::{self, RichText};
use loanmaster_core::statements::{self, LOAN_COLUMNS, LoanScope, SAVINGS_COLUMNS, Statement, StatementConfig};
use loanmaster_core::{Journal, dates};
use loanmaster_reports::Branding;

use super::columns::Columns;
use crate::app::{Action, Notice};
use crate::task::{PendingTask, Task};
use crate::theme;
use crate::widgets;

mod output;
mod period;

use period::PeriodPicker;

struct Person {
    id: i64,
    name: String,
    label: String,
    search: String,
    email: String,
    retired: bool,
}

pub struct Statements {
    people: Vec<Person>,
    chosen: BTreeSet<i64>,
    individual: bool,
    filter: String,
    loans: LoanScope,
    period: PeriodPicker,
    show_loans: bool,
    show_savings: bool,
    loan_columns: Columns,
    savings_columns: Columns,
    excel: bool,
    email: bool,
}

impl Statements {
    /// The ledger shortcut targets one member. Reports offers the full roster.
    pub fn open(journal: &Journal, member: Option<i64>) -> Action {
        match Self::new(journal, member) {
            Ok(dialog) => Action::dialog(dialog),
            Err(e) => Action::Notice(Notice::from_error("Statements could not be opened", &e)),
        }
    }

    fn new(journal: &Journal, member: Option<i64>) -> loanmaster_core::Result<Self> {
        let members = match member {
            Some(id) => vec![journal.members().get(id)?.ok_or(loanmaster_core::Error::MemberNotFound(id))?],
            None => journal.members().all()?,
        };
        let people = members.into_iter().map(|m| {
            let label = [m.name.as_str(), m.pf_no.as_str(), m.phone.as_str()]
                .into_iter().filter(|s| !s.is_empty()).collect::<Vec<_>>().join("  ·  ");
            Person { id: m.id, retired: !m.is_active(), name: m.name, search: label.to_lowercase(), label, email: m.email }
        }).collect();
        let names = |list: &[&str]| list.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        Ok(Self {
            people,
            chosen: member.into_iter().collect(),
            individual: member.is_some(),
            filter: String::new(),
            loans: LoanScope::Active,
            period: PeriodPicker::new(journal)?,
            show_loans: true,
            show_savings: true,
            loan_columns: Columns::named(&names(&LOAN_COLUMNS)),
            savings_columns: Columns::named(&names(&SAVINGS_COLUMNS)),
            excel: false,
            email: false,
        })
    }

    fn prepare(&self, journal: &Journal, id: i64, config: &StatementConfig) -> loanmaster_core::Result<Statement> {
        let (from, to) = self.period.span(journal, id)?;
        statements::prepare(journal, id, &dates::format(from), &dates::format(to), config)
    }

    fn config(&self) -> StatementConfig {
        StatementConfig {
            show_loans: self.show_loans,
            show_savings: self.show_savings,
            loans: self.loans,
            columns: self.loan_columns.chosen(),
            savings_columns: self.savings_columns.chosen(),
            ..StatementConfig::default()
        }
    }

    fn problem(&self) -> Option<&'static str> {
        if self.chosen.is_empty() {
            Some("Select at least one member.")
        } else if self.period.reversed() {
            Some("The period ends before it starts.")
        } else if !self.show_loans && !self.show_savings {
            Some("Include loans, savings, or both.")
        } else if self.show_loans && !self.loan_columns.has_chosen() {
            Some("Choose at least one loan column.")
        } else if self.show_savings && !self.savings_columns.has_chosen() {
            Some("Choose at least one savings column.")
        } else {
            None
        }
    }

    fn generate(&self, ctx: &egui::Context, journal: &Journal, actions: &mut Vec<Action>) -> bool {
        let config = self.config();
        let mut selected = self.people.iter().filter(|p| self.chosen.contains(&p.id));
        if self.individual || (self.email && self.chosen.len() == 1) {
            let Some(person) = selected.next() else { return false };
            let recipient = person.email.trim().to_owned();
            if self.email && super::mail::validate(&recipient).is_err() {
                actions.push(Action::Notice(Notice::info("Email statement", "Add a valid email address to this member’s record first.")));
                return false;
            }
            let statement = match self.prepare(journal, person.id, &config) {
                Ok(s) if !s.is_empty() => s,
                Ok(_) => {
                    actions.push(Action::Notice(Notice::info("Member statement", "No transactions or balances for this period. Try another period or include all loans.")));
                    return false;
                }
                Err(e) => {
                    actions.push(Action::Notice(Notice::from_error("Statement preparation failed", &e)));
                    return false;
                }
            };
            let excel = self.excel;
            let branding = Branding::of(journal);
            if !self.email {
                let Some(folder) = super::files::folder("Save Statement and Open for Printing") else { return false };
                let task = Task::prepare(ctx, "Saving statement", move |_| {
                    let result = output::save(&folder, &statement, &config, &branding, excel);
                    Box::new(move |actions: &mut Vec<Action>| match result {
                        Ok(path) => super::files::saved(actions, "Statement", &path),
                        Err(e) => actions.push(Action::Notice(Notice::warning("Statement export failed", e.to_string()))),
                    })
                });
                actions.push(Action::Task(task));
                return true;
            }
            let ext = if excel { "xlsx" } else { "pdf" };
            let name = format!("Statement-{}-{}_to_{}.{ext}", person.id, statement.from, statement.to);
            let Some(path) = super::files::save_as("Save email attachment", &name, &[("Statement", ext)]) else { return false };
            let subject = format!("Member statement, {} to {}", statement.from, statement.to);
            let task = Task::prepare(ctx, "Preparing statement email", move |_| {
                let result = if excel {
                    loanmaster_reports::write_statement_xlsx(&statement, &config, &branding, &path)
                } else {
                    loanmaster_reports::write_statement_pdf(&statement, &config, &branding, &path)
                };
                Box::new(move |actions: &mut Vec<Action>| match result {
                    Ok(()) => super::mail::draft(actions, &recipient, &subject, &path),
                    Err(e) => actions.push(Action::Notice(Notice::warning("Statement export failed", e.to_string()))),
                })
            });
            actions.push(Action::Task(task));
            return true;
        }
        let Some(folder) = super::files::folder("Select Folder to Save Statements") else { return false };
        // Keep journal reads on the window thread. The worker only writes finished data.
        let mut prepared = Vec::new();
        for person in selected {
            let statement = self.prepare(journal, person.id, &config).map_err(|e| {
                log::error!("Statement for member {} could not be prepared: {e}", person.id);
                e.to_string()
            });
            prepared.push(Prepared {
                name: person.name.clone(),
                draft: self.email.then(|| (person.id, person.email.trim().to_owned())),
                statement,
            });
        }
        let task = batch(ctx, prepared, config, Branding::of(journal), folder, self.excel);
        actions.push(Action::Task(task));
        true
    }

    fn members(&mut self, ui: &mut egui::Ui) {
        let p = theme::palette(ui.ctx());
        ui.set_width(345.0);
        ui.strong("Members");
        widgets::filter_box(ui, &mut self.filter, "Name, PF number or phone…", f32::INFINITY);
        let needle = self.filter.trim().to_lowercase();
        let shown: Vec<_> = self.people.iter().filter(|person| person.search.contains(&needle)).collect();
        egui::Frame::new().stroke(egui::Stroke::new(1.0, p.border)).corner_radius(6).inner_margin(4).show(ui, |ui| {
            egui::ScrollArea::vertical().id_salt("statement_people").max_height(275.0).auto_shrink([false, false]).show(ui, |ui| {
                for person in &shown {
                    let mut ticked = self.chosen.contains(&person.id);
                    let mut text = RichText::new(&person.label);
                    if person.retired {
                        text = text.color(p.muted);
                    }
                    if ui.checkbox(&mut ticked, text).changed() {
                        if ticked {
                            self.chosen.insert(person.id);
                        } else {
                            self.chosen.remove(&person.id);
                        }
                    }
                }
                if shown.is_empty() {
                    ui.label(RichText::new("No member matches.").color(p.muted));
                }
            });
        });
        ui.horizontal(|ui| {
            let all = if needle.is_empty() { "Select All" } else { "Select Shown" };
            if ui.button(all).clicked() {
                self.chosen.extend(shown.iter().map(|person| person.id));
            }
            if ui.button("Clear All").clicked() {
                self.chosen.clear();
            }
            ui.label(RichText::new(format!("{} selected", self.chosen.len())).color(p.muted));
        });
        let hidden = self.chosen.len() - shown.iter().filter(|person| self.chosen.contains(&person.id)).count();
        if hidden > 0 {
            ui.colored_label(p.warning, format!("{hidden} selected outside this filter will also be included."));
        }
    }

    fn options(&mut self, ui: &mut egui::Ui) {
        let p = theme::palette(ui.ctx());
        if self.individual {
            ui.label(RichText::new(&self.people[0].label).strong().size(16.0));
            ui.separator();
        }
        self.period.show(ui);
        ui.label(RichText::new("Opening balances appear as “Balance b/f”.").small().color(p.muted));
        ui.add_space(6.0);
        ui.separator();
        ui.strong("Include");
        ui.horizontal(|ui| {
            ui.checkbox(&mut self.show_loans, "Loans");
            ui.checkbox(&mut self.show_savings, "Savings / Shares");
        });
        if self.show_loans {
            ui.horizontal(|ui| {
                ui.radio_value(&mut self.loans, LoanScope::Active, "Active loans");
                ui.radio_value(&mut self.loans, LoanScope::All, "All loans");
            });
            let loans = match self.loans {
                LoanScope::Active => "Only loans still owing at the end of the period.",
                LoanScope::All => "Includes loans paid off during the period.",
            };
            ui.label(RichText::new(loans).small().color(p.muted));
        }
        ui.add_space(4.0);
        ui.collapsing("Customize columns", |ui| {
            if self.show_loans {
                ui.label("Loans");
                self.loan_columns.show(ui, "statement_loan_columns", 150.0);
            }
            if self.show_savings {
                ui.label("Savings / Shares");
                self.savings_columns.show(ui, "statement_savings_columns", 110.0);
            }
        });
        if !self.chosen.is_empty() && !self.period.reversed() && let Some(problem) = self.problem() {
            ui.colored_label(p.danger, problem);
        }
    }

    pub fn show(&mut self, ctx: &egui::Context, journal: &Journal, actions: &mut Vec<Action>) -> bool {
        let p = theme::palette(ctx);
        let mut open = true;
        let mut close = false;
        let title = if self.individual { "Member statement" } else { "Statements" };
        let id = egui::Id::new((title, self.individual.then(|| self.people[0].id)));
        egui::Window::new(title).id(id).open(&mut open).collapsible(false).resizable(false).show(ctx, |ui| {
            egui::ScrollArea::vertical().max_height(widgets::dialog_room(ctx)).show(ui, |ui| {
                ui.horizontal_top(|ui| {
                    if !self.individual {
                        ui.vertical(|ui| self.members(ui));
                        ui.add_space(12.0);
                    }
                    ui.vertical(|ui| {
                        ui.set_width(if self.individual { 500.0 } else { 405.0 });
                        self.options(ui);
                    });
                });
            });
            super::footer(ui, |ui| {
                let problem = self.problem();
                let button = if self.individual && !self.email { "Save and open…" } else { "Generate…" };
                if widgets::primary_enabled(ui, problem.is_none(), button, p.accent, problem.unwrap_or_default())
                    && self.generate(ctx, journal, actions)
                {
                    close = true;
                }
                if ui.button("Cancel").clicked() || widgets::escape(ui) {
                    close = true;
                }
                ui.add_space(12.0);
                ui.checkbox(&mut self.email, "Email drafts").on_hover_text(
                    "Open a draft for one member, or save a separate addressed .eml file for each selected member."
                );
                ui.radio_value(&mut self.excel, true, "Excel");
                ui.radio_value(&mut self.excel, false, "PDF");
                ui.label("Save as");
            });
        });
        open && !close
    }
}

/// What became of each member's statement.
#[derive(Default)]
struct Outcome {
    saved: Vec<String>,
    empty: Vec<String>,
    failed: Vec<String>,
    stopped: bool,
}

/// "A, B and 3 more": a long list capped so the summary stays readable.
fn names(list: &[String]) -> String {
    const CAP: usize = 10;
    if list.len() <= CAP { list.join(", ") } else { format!("{}, and {} more", list[..CAP].join(", "), list.len() - CAP) }
}

struct Prepared {
    name: String,
    draft: Option<(i64,String)>,
    statement: Result<Statement,String>,
}

fn batch(ctx: &egui::Context, prepared: Vec<Prepared>, config: StatementConfig, branding: Branding, folder: PathBuf, excel: bool) -> PendingTask {
    Task::prepare(ctx, "Generating Statements", move |reporter| {
        let mut outcome = Outcome::default();
        let count = prepared.len();
        for (i, Prepared {name, draft, statement}) in prepared.into_iter().enumerate() {
            if !reporter.step(i, count, &format!("Generating statement for {name}…")) {
                outcome.stopped = true;
                break;
            }
            let statement = match statement {
                Ok(statement) => statement,
                Err(_) => {
                    outcome.failed.push(name);
                    continue;
                }
            };
            if statement.is_empty() {
                outcome.empty.push(name);
                continue;
            }
            if let Some((id,address))=draft {
                let result=(|| -> Result<(),String> {
                    super::mail::validate(&address).map_err(|e|e.to_string())?;
                    let directory=tempfile::tempdir().map_err(|e|e.to_string())?;
                    let ext=if excel {"xlsx"} else {"pdf"};
                    let attachment=directory.path().join(format!("Statement-{id}.{ext}"));
                    if excel {
                        loanmaster_reports::write_statement_xlsx(&statement,&config,&branding,&attachment)
                    } else {
                        loanmaster_reports::write_statement_pdf(&statement,&config,&branding,&attachment)
                    }.map_err(|e|e.to_string())?;
                    let subject=format!("Member statement, {} to {}",statement.from,statement.to);
                    super::mail::save_statement_draft(&folder,id,&address,&subject,&attachment).map_err(|e|e.to_string())
                })();
                match result {
                    Ok(())=>outcome.saved.push(name),
                    Err(e)=>outcome.failed.push(format!("{name} ({e})"))
                }
                continue;
            }
            match output::save(&folder, &statement, &config, &branding, excel) {
                Ok(_) => outcome.saved.push(name),
                Err(e) => {
                    log::error!("Statement for {name} could not be written: {e}");
                    outcome.failed.push(name);
                }
            }
        }
        reporter.step(count, count, "Done.");
        Box::new(move |actions: &mut Vec<Action>| {
            let mut lines = vec![format!("Saved {} statement(s) to:\n{}", outcome.saved.len(), folder.display())];
            if !outcome.empty.is_empty() {
                lines.push(format!("{} skipped — nothing to show for this period: {}", outcome.empty.len(), names(&outcome.empty)));
            }
            if !outcome.failed.is_empty() {
                lines.push(format!("{} failed — see the log: {}", outcome.failed.len(), names(&outcome.failed)));
            }
            if outcome.stopped {
                lines.push("Stopped before the rest; the statements already saved were kept.".into());
            }
            let text = lines.join("\n\n");
            actions.push(Action::Status(format!("Saved {} statement(s) to {}", outcome.saved.len(), folder.display())));
            actions.push(Action::Notice(if !outcome.failed.is_empty() {
                Notice::warning("Batch complete with problems", text)
            } else if outcome.saved.is_empty() {
                Notice::warning("Nothing saved", text)
            } else {
                Notice::info("Batch complete", text)
            }));
        })
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enabled_sections_need_at_least_one_column() {
        let journal = crate::tests::sample();
        let id = journal.members().all().unwrap()[0].id;
        let mut dialog = Statements::new(&journal, Some(id)).unwrap();
        assert!(dialog.problem().is_none());
        dialog.loan_columns = Columns::default();
        assert_eq!(dialog.problem(), Some("Choose at least one loan column."));
        dialog.show_loans = false;
        assert!(dialog.problem().is_none());
        dialog.savings_columns = Columns::default();
        assert_eq!(dialog.problem(), Some("Choose at least one savings column."));
        dialog.show_savings = false;
        assert_eq!(dialog.problem(), Some("Include loans, savings, or both."));
    }

    #[test]
    fn a_roster_read_error_does_not_look_like_a_blank_journal() {
        let journal = Journal::open_in_memory().unwrap();
        journal.conn().execute_batch("CREATE TEMP VIEW individuals AS SELECT * FROM missing_table").unwrap();
        assert!(matches!(Statements::open(&journal, None), Action::Notice(_)));
    }
}
