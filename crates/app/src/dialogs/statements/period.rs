//! Dates shown in the preview and used by every statement output.

use chrono::{Datelike, NaiveDate};
use eframe::egui::{self, RichText};
use loanmaster_core::{Journal, Result, dates, statements};

use crate::{theme, widgets};

#[derive(PartialEq, Eq)]
enum Mode {
    FinancialYear,
    WholeHistory,
    Dates,
}

struct FinancialPeriod {
    label: String,
    from: NaiveDate,
    to: NaiveDate,
}

fn year_label(start: NaiveDate) -> String {
    format!("{} – {}", start.format("%b %Y"), dates::add_months(start, 11).format("%b %Y"))
}

/// A fiscal year starts on the first of a month. Each upper bound is the
/// day before the next period, capped at the date the dialog was opened.
fn periods(start: NaiveDate, today: NaiveDate) -> Vec<FinancialPeriod> {
    let mut choices = Vec::new();
    let mut add = |label: String, from: NaiveDate, months| {
        if from <= today {
            let to = dates::add_days(dates::add_months(from, months), -1).min(today);
            choices.push(FinancialPeriod { label, from, to });
        }
    };
    let year = if today < dates::add_months(start, 12) { "Year to date" } else { "Full year" };
    add(year.into(), start, 12);
    for q in 0..4 {
        let from = dates::add_months(start, 3 * q);
        let last = dates::add_months(from, 2);
        add(format!("Q{} · {} – {}", q + 1, from.format("%b"), last.format("%b")), from, 3);
    }
    for month in 0..12 {
        let from = dates::add_months(start, month);
        add(from.format("%B %Y").to_string(), from, 1);
    }
    choices
}

pub(super) struct PeriodPicker {
    mode: Mode,
    today: NaiveDate,
    years: Vec<NaiveDate>,
    year: usize,
    choices: Vec<FinancialPeriod>,
    choice: usize,
    from: NaiveDate,
    to: NaiveDate,
}

impl PeriodPicker {
    pub(super) fn new(journal: &Journal) -> Result<Self> {
        let today = journal.today();
        let years = statements::financial_year_starts(journal, today)?;
        let this_month = today.with_day(1).unwrap_or(today);
        Ok(Self {
            mode: Mode::FinancialYear,
            today,
            choices: periods(years[0], today),
            years,
            year: 0,
            choice: 0,
            // Custom dates start with the last complete month.
            from: dates::add_months(this_month, -1),
            to: dates::add_days(this_month, -1),
        })
    }

    pub(super) fn reversed(&self) -> bool {
        self.mode == Mode::Dates && self.to < self.from
    }

    fn range(&self) -> Option<(NaiveDate, NaiveDate)> {
        match self.mode {
            Mode::FinancialYear => {
                let selected = &self.choices[self.choice];
                Some((selected.from, selected.to))
            }
            Mode::Dates => Some(statements::whole_months(self.from, self.to)),
            Mode::WholeHistory => None,
        }
    }

    pub(super) fn span(&self, journal: &Journal, member: i64) -> Result<(NaiveDate, NaiveDate)> {
        if let Some(range) = self.range() {
            return Ok(range);
        }
        let first = journal.ledger().earliest_date_for(&[member])?;
        let from = first.as_deref().and_then(dates::parse).unwrap_or(self.today).min(self.today);
        Ok((from, self.today))
    }

    fn financial_year(&mut self, ui: &mut egui::Ui) {
        egui::Grid::new("statement_year_and_period").num_columns(2).spacing([16.0, 6.0]).show(ui, |ui| {
            ui.label("Year");
            let previous = self.year;
            egui::ComboBox::from_id_salt("statement_year")
                .width(220.0)
                .selected_text(year_label(self.years[self.year]))
                .show_ui(ui, |ui| {
                    for (i, start) in self.years.iter().enumerate() {
                        ui.selectable_value(&mut self.year, i, year_label(*start));
                    }
                });
            if self.year != previous {
                self.choices = periods(self.years[self.year], self.today);
                self.choice = 0;
            }
            ui.end_row();
            ui.label("Financial period");
            egui::ComboBox::from_id_salt("statement_period")
                .width(220.0)
                .height(300.0)
                .selected_text(&self.choices[self.choice].label)
                .show_ui(ui, |ui| {
                    for (i, period) in self.choices.iter().enumerate() {
                        ui.selectable_value(&mut self.choice, i, &period.label);
                    }
                });
            ui.end_row();
        });
    }

    pub(super) fn show(&mut self, ui: &mut egui::Ui) {
        let p = theme::palette(ui.ctx());
        ui.strong("Statement period");
        ui.horizontal(|ui| {
            ui.radio_value(&mut self.mode, Mode::FinancialYear, "Financial year");
            ui.radio_value(&mut self.mode, Mode::WholeHistory, "Whole history");
            ui.radio_value(&mut self.mode, Mode::Dates, "Custom dates");
        });
        match self.mode {
            Mode::FinancialYear => self.financial_year(ui),
            Mode::WholeHistory => (),
            Mode::Dates => {
                ui.horizontal(|ui| {
                    ui.label("From");
                    widgets::date(ui, "statements_from", &mut self.from);
                    ui.label("to");
                    widgets::date(ui, "statements_to", &mut self.to);
                });
            }
        }
        if self.reversed() {
            ui.colored_label(p.danger, "The period ends before it starts.");
        } else if let Some((from, to)) = self.range() {
            let label = if self.mode == Mode::Dates { "Whole months" } else { "Covers" };
            ui.label(RichText::new(format!("{label} {} to {}", from.format("%-d %b %Y"), to.format("%-d %b %Y"))).strong().color(p.accent));
        } else {
            ui.label(format!("From each member’s first entry to {}", self.today.format("%-d %b %Y")));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn date(s: &str) -> NaiveDate {
        dates::parse(s).unwrap()
    }

    #[test]
    fn quarters_cross_new_year_and_months_include_leap_days() {
        let choices = periods(date("2023-11-01"), date("2026-12-18"));
        assert_eq!(choices.len(), 17);
        for (i, label, first, last) in [
            (0, "Full year", "2023-11-01", "2024-10-31"),
            (1, "Q1 · Nov – Jan", "2023-11-01", "2024-01-31"),
            (2, "Q2 · Feb – Apr", "2024-02-01", "2024-04-30"),
            (8, "February 2024", "2024-02-01", "2024-02-29"),
            (16, "October 2024", "2024-10-01", "2024-10-31"),
        ] {
            let choice = &choices[i];
            assert_eq!((choice.label.as_str(), choice.from, choice.to), (label, date(first), date(last)));
        }
    }

    #[test]
    fn only_started_periods_are_available_in_the_current_year() {
        let journal = Journal::open_in_memory().unwrap();
        journal.settings().set("fy_start_month", "July").unwrap();
        journal.set_today(date("2026-10-08"));
        let mut picker = PeriodPicker::new(&journal).unwrap();
        assert_eq!(picker.range(), Some((date("2026-07-01"), date("2026-10-08"))));
        assert_eq!(picker.choices.len(), 1 + 2 + 4);
        for i in [2, 6] {
            picker.choice = i;
            assert_eq!(picker.range(), Some((date("2026-10-01"), date("2026-10-08"))));
        }
        picker.mode = Mode::Dates;
        assert_eq!(picker.range(), Some((date("2026-09-01"), date("2026-09-30"))));
    }
}
