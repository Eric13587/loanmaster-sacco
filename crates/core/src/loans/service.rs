//! A loan's lifecycle: issue, deduct, catch up, top up, buy off, delete.
//!
//! Segregated model: `loans.balance` is principal only; interest is charged
//! month by month out of `unearned_interest` into `interest_balance`, and a
//! deduction settles interest before principal. After writing, each operation
//! re-derives the member's loans (see [`super::projection`]) so the ledger's
//! running balances follow from its facts.
//!
//! Each operation is one transaction: it happens whole or not at all. One
//! that leaves the loan's history worse than it found it — out of order,
//! months unaccounted for, repaid beyond what it owed — is refused
//! ([`super::guards`]).

use super::guards;
use super::projection::project_member;
use super::suspensions::{date_in_suspension, loan_windows, resume};
use crate::Journal;
use crate::dates;
use crate::db::ledger::NewEntry;
use crate::db::loans::{LoanState, NewLoan};
use crate::db::model::{LOAN_ACTIVE, LOAN_PAID, Loan, event};
use crate::error::{Error, Result};
use crate::money::{MoneyMode, round2};
use crate::policy::{self, Operation};


/// What a loan is written at: its own rate, else the journal's default.
pub fn loan_rate(journal: &Journal, loan: &Loan) -> f64 {
    loan.interest_rate.unwrap_or_else(|| journal.settings().default_interest_rate())
}

pub(crate) fn require_loan(journal: &Journal, member_id: i64, reference: &str) -> Result<Loan> {
    journal
        .loans()
        .by_ref(member_id, reference)?
        .ok_or_else(|| Error::LoanNotFound(reference.to_string()))
}

fn require_active(loan: &Loan) -> Result<()> {
    if loan.is_active() {
        Ok(())
    } else {
        Err(Error::LoanInactive { reference: loan.reference.clone(), status: loan.status.clone() })
    }
}

/// When a loan is next due, stepped over its suspended months; `None` while
/// it is suspended until further notice, or has no due date.
fn stepped_due(journal: &Journal, loan: &Loan) -> Result<Option<String>> {
    let Some(mut due) = dates::parse(loan.due()) else { return Ok(None) };
    let windows = loan_windows(journal, loan.id)?;
    for _ in 0..600 {
        if !date_in_suspension(&dates::format(due), &windows) {
            return Ok(Some(dates::format(due)));
        }
        due = dates::add_months(due, 1);
    }
    Ok(None)
}

/// An entry that changes a loan's terms — a top-up, a buy-off — goes after
/// the loan's history, never in the middle of it (what follows was worked
/// out without it), never past the month it is due for (the months between
/// would be unaccounted for), and never in a month to come.
fn not_ahead_or_behind(journal: &Journal, member_id: i64, reference: &str, date: &str, what: &str) -> Result<()> {
    if let Some(why) = journal.date_ahead(date) {
        return Err(Error::NotAllowed(vec![why]));
    }
    if let Some(loan) = journal.loans().by_ref(member_id, reference)?
        && let Some(due) = stepped_due(journal, &loan)?
        && dates::date_part(date) > due.as_str()
    {
        return Err(Error::NotAllowed(vec![format!(
            "{reference} is due on {due} first. {what} on {} would leave the months between unaccounted for — \
             take or record them first, or date it on or before {due}.",
            dates::date_part(date)
        )]));
    }
    if let Some(last) = journal.ledger().last_date(member_id, reference)?
        && dates::date_part(date) < dates::date_part(&last)
    {
        return Err(Error::NotAllowed(vec![format!(
            "{what} on {} would fall before {reference}'s entry of {}; it goes on or after the loan's last entry.",
            dates::date_part(date),
            dates::date_part(&last)
        )]));
    }
    Ok(())
}

/// Keep the member's cached deduction — the sum of their active instalments.
pub fn recalculate_default_deduction(journal: &Journal, member_id: i64) -> Result<()> {
    let total: f64 = journal.loans().active_for_member(member_id)?.iter().map(|l| l.installment).sum();
    journal.members().set_default_deduction(member_id, priced(total, journal.settings().money_mode()))
}

/// Make a change to one loan as one transaction, refused if it leaves the
/// loan worse than it was ([`guards::keep_sound`]).
fn guarded<T>(journal: &Journal, member_id: i64, reference: &str, change: impl FnOnce() -> Result<T>) -> Result<T> {
    journal.transaction(|| {
        let sound = guards::soundness(journal, member_id, reference)?;
        let done = change()?;
        if journal.loans().by_ref(member_id, reference)?.is_some() {
            guards::keep_sound(journal, member_id, reference, &sound)?;
        }
        Ok(done)
    })
}

fn settle(journal: &Journal, member_id: i64) -> Result<()> {
    project_member(journal, member_id)?;
    recalculate_default_deduction(journal, member_id)
}

/// The figures a new loan is written with.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct LoanTerms {
    pub interest_total: f64,
    pub total_repayment: f64,
    pub installment: f64,
    pub monthly_interest: f64,
}

/// The original whole-shilling calculator.
pub fn terms_for(principal: f64, duration_months: i64, rate: f64) -> LoanTerms {
    terms_for_mode(principal, duration_months, rate, MoneyMode::WholeShillings)
}

/// Preserve the original calculation in whole-shilling journals. In cents
/// mode each advance earns its own cent-rounded amount of flat interest.
pub(super) fn priced(amount: f64, mode: MoneyMode) -> f64 {
    match mode {
        MoneyMode::WholeShillings => amount,
        MoneyMode::Cents => round2(amount),
    }
}

/// Round up to the unit of collection. The last payment can then be smaller
/// than the quoted instalment, never larger. Divide whole cents so 0.07 / 7
/// cannot accidentally round up to two cents.
pub(super) fn monthly_charge(amount: f64, months: f64, mode: MoneyMode) -> f64 {
    match mode {
        MoneyMode::WholeShillings => (amount / months).ceil(),
        MoneyMode::Cents => ((amount * 100.0).round() / months).ceil() / 100.0,
    }
}

/// Flat interest over the term, using the same precision as the loan issue.
pub fn terms_for_mode(principal: f64, duration_months: i64, rate: f64, mode: MoneyMode) -> LoanTerms {
    let principal = priced(principal, mode);
    let interest_total = priced(principal * rate, mode);
    let total_repayment = priced(principal + interest_total, mode);
    let months = duration_months.max(1) as f64;
    LoanTerms {
        interest_total,
        total_repayment,
        installment: monthly_charge(total_repayment, months, mode),
        monthly_interest: monthly_charge(interest_total, months, mode),
    }
}

/// The largest whole principal whose instalment over `months` at `rate` is no
/// more than `deduction` — "what can this member borrow if they can afford
/// 2,300 a month?". `None` when the inputs cannot have an answer.
pub fn principal_for_deduction(deduction: f64, months: i64, rate: f64) -> Option<f64> {
    principal_for_deduction_mode(deduction, months, rate, MoneyMode::WholeShillings)
}

/// The largest principal that fits the deduction, at the journal's precision.
pub fn principal_for_deduction_mode(deduction: f64, months: i64, rate: f64, mode: MoneyMode) -> Option<f64> {
    if !deduction.is_finite() || deduction <= 0.0 || months < 1 || !rate.is_finite() || rate < 0.0 {
        return None;
    }
    if mode == MoneyMode::Cents {
        // Search whole cents against the actual quote. Dividing by 1 + rate
        // alone cannot account for rounding interest on the advance.
        let mut high = ((deduction * 100.0).round() as u64).checked_mul(months as u64)?;
        let mut low = 0;
        while low < high {
            let mid = low + (high - low).div_ceil(2);
            if terms_for_mode(mid as f64 / 100.0, months, rate, mode).installment <= deduction {
                low = mid;
            } else {
                high = mid - 1;
            }
        }
        return (low > 0).then_some(low as f64 / 100.0);
    }
    let mut principal = (deduction * months as f64 / (1.0 + rate) + 0.5).floor();
    while principal > 0.0 && terms_for(principal, months, rate).installment > deduction {
        principal -= 1.0;
    }
    (principal > 0.0).then_some(principal)
}

#[derive(Debug, Clone, PartialEq)]
pub struct Issued {
    pub reference: String,
    pub installment: f64,
}

/// Issue a new loan. The first deduction falls a month after issue, or in the
/// month of issue when the journal says so.
pub fn issue(
    journal: &Journal,
    member_id: i64,
    principal: f64,
    duration_months: i64,
    date: &str,
    rate: Option<f64>,
) -> Result<Issued> {
    let mode = journal.settings().money_mode();
    let principal = priced(principal, mode);
    if !principal.is_finite() || principal <= 0.0 {
        return Err(Error::invalid("A loan must be for more than zero."));
    }
    if duration_months < 1 {
        return Err(Error::invalid("A loan must run for at least one month."));
    }
    let issued = dates::parse(date).ok_or_else(|| Error::invalid(format!("{date} is not a date.")))?;
    if let Some(why) = journal.date_ahead(date) {
        return Err(Error::NotAllowed(vec![why]));
    }
    let rate = rate.unwrap_or_else(|| journal.settings().default_interest_rate());
    let terms = terms_for_mode(principal, duration_months, rate, mode);
    let next_due = if journal.settings().deduct_same_month() {
        dates::format(issued)
    } else {
        dates::format(dates::add_months(issued, 1))
    };
    let date = dates::format(issued);

    journal.transaction(|| {
        let reference = journal.loans().next_reference(member_id)?;
        journal.loans().add(&NewLoan {
            member_id,
            reference: &reference,
            principal,
            total_amount: terms.total_repayment,
            installment: terms.installment,
            monthly_interest: terms.monthly_interest,
            start_date: &date,
            next_due_date: &next_due,
            unearned_interest: terms.interest_total,
            duration_months,
            interest_rate: rate,
        })?;
        // A new loan has no history: it opens at its own principal.
        journal.ledger().add(&NewEntry {
            member_id,
            date: date.clone(),
            event_type: event::LOAN_ISSUED.into(),
            loan_ref: reference.clone(),
            added: principal,
            balance: principal,
            notes: crate::notes::issued_mode(principal, terms.interest_total, duration_months, mode),
            installment_amount: terms.installment,
            principal_balance: principal,
            ..NewEntry::default()
        })?;
        settle(journal, member_id)?;
        Ok(Issued { reference, installment: terms.installment })
    })
}

/// A schedule already written in cents still needs cent arithmetic after
/// the journal switches back to whole-shilling quotes.
fn schedule_mode(journal: &Journal, loan: &Loan) -> MoneyMode {
    if loan.installment.fract() != 0.0 || loan.monthly_interest.fract() != 0.0 {
        MoneyMode::Cents
    } else {
        journal.settings().money_mode()
    }
}

struct Payment {
    accrual: f64,
    interest: f64,
    principal: f64,
    total: f64,
}

/// The same month for a single deduction, catch-up and Auto. Keep each
/// remaining balance at cent precision so a floating-point remainder cannot
/// produce another month's payment.
fn take_month(loan: &mut Loan, mode: MoneyMode) -> Payment {
    let price = |value| priced(value, mode);
    let accrual = price(loan.monthly_interest.min(loan.unearned_interest));
    loan.unearned_interest = price(loan.unearned_interest - accrual);
    loan.interest_balance = price(loan.interest_balance + accrual);
    let interest = price(loan.installment.min(loan.interest_balance.max(0.0)));
    let principal = price((loan.installment - interest).max(0.0).min(loan.balance));
    loan.balance = price(loan.balance - principal);
    loan.interest_balance = price(loan.interest_balance - interest);
    Payment { accrual, interest, principal, total: price(interest + principal) }
}

/// Take one month's deduction: accrue the month's interest, then settle
/// interest before principal with the instalment.
pub fn deduct(journal: &Journal, member_id: i64, reference: &str) -> Result<()> {
    guarded(journal, member_id, reference, || {
        let mut loan = require_loan(journal, member_id, reference)?;
        require_active(&loan)?;
        if loan.is_suspended {
            // A suspension whose end has come has run its course: it resumes
            // at its end, as catch-up and the Ledger Grid resume it.
            match loan.suspend_until.as_deref().map(dates::date_part).filter(|u| !u.is_empty()) {
                Some(until) if journal.date_ahead(until).is_none() => {
                    resume(journal, loan.id, Some(until))?;
                    loan = require_loan(journal, member_id, reference)?;
                }
                until => return Err(Error::LoanSuspended { reference: reference.into(), until: until.map(str::to_string) }),
            }
        }
        // Step over recorded suspension months, so the deduction lands on the
        // first month not suspended — the term extends.
        let windows = loan_windows(journal, loan.id)?;
        if !windows.is_empty() && date_in_suspension(loan.due(), &windows) {
            let mut due = dates::parse(loan.due()).ok_or_else(|| Error::invalid("The loan has no due date."))?;
            for _ in 0..600 {
                if !date_in_suspension(&dates::format(due), &windows) {
                    break;
                }
                due = dates::add_months(due, 1);
            }
            loan.next_due_date = Some(dates::format(due));
            journal.loans().set_next_due(loan.id, loan.due())?;
        }

        let previous = LoanState::of(&loan).to_json();
        let date = loan.due().to_string();
        if dates::parse(&date).is_none() {
            return Err(Error::invalid(format!("{reference} has no valid due date.")));
        }
        if journal.date_ahead(&date).is_some() {
            return Err(Error::NotAllowed(vec![format!(
                "{reference} is next due on {}, in a month that has not come yet.",
                dates::date_part(&date)
            )]));
        }

        let mode = schedule_mode(journal, &loan);
        let Payment { accrual, interest: interest_pay, principal: principal_pay, total: payment } = take_month(&mut loan, mode);
        let position = journal.ledger().loan_position(member_id, reference)?;
        let (mut running, mut running_interest) = (position.balance, position.interest_balance);
        if accrual > 0.0 {
            running = priced(running + accrual, mode);
            running_interest = priced(running_interest + accrual, mode);
            journal.ledger().add(&NewEntry {
                member_id,
                date: date.clone(),
                event_type: event::INTEREST.into(),
                loan_ref: reference.into(),
                added: accrual,
                balance: running,
                notes: "Monthly interest".into(),
                interest_amount: accrual,
                principal_balance: position.principal_balance,
                interest_balance: running_interest,
                previous_state: Some(previous.clone()),
                ..NewEntry::default()
            })?;
        }

        journal.ledger().add(&NewEntry {
            member_id,
            date: date.clone(),
            event_type: event::REPAYMENT.into(),
            loan_ref: reference.into(),
            deducted: payment,
            balance: priced(running - payment, mode),
            notes: "Monthly deduction".into(),
            principal_balance: priced(position.principal_balance - principal_pay, mode),
            interest_balance: priced(running_interest - interest_pay, mode),
            principal_portion: principal_pay,
            interest_portion: interest_pay,
            previous_state: Some(previous),
            ..NewEntry::default()
        })?;

        let status = if loan.balance > 0.0 { LOAN_ACTIVE } else { LOAN_PAID };
        let next_due = dates::add_months_str(&date, 1).unwrap_or_default();
        journal.loans().set_status(
            loan.id,
            loan.balance,
            &next_due,
            status,
            Some(loan.interest_balance),
            Some(loan.unearned_interest),
        )?;
        settle(journal, member_id)
    })
}

/// Deduct every month due up to `target` (default today), stepping over
/// suspended months. Returns the number of deductions taken.
pub fn catch_up(journal: &Journal, member_id: i64, reference: &str, target: Option<&str>) -> Result<usize> {
    policy::enforce(journal, &Operation::new("loan.catch_up", member_id).for_loan(reference))?;
    let limit = dates::format(target.and_then(dates::parse).unwrap_or_else(|| journal.today()).min(journal.latest_entry_date()));
    guarded(journal, member_id, reference, || {
        let mut loan = require_loan(journal, member_id, reference)?;
        require_active(&loan)?;

        if loan.is_suspended {
            let until = loan.suspend_until.clone().filter(|s| !s.is_empty());
            let windows = loan_windows(journal, loan.id)?;
            // The resume date is the first due date *not* suspended — the
            // half-open window every reader of a suspension uses.
            if let Some(until) = until.as_deref().filter(|u| loan.due() >= *u) {
                resume(journal, loan.id, Some(until))?;
            } else if !windows.is_empty() && !date_in_suspension(loan.due(), &windows) {
                // Suspended, but the due month sits before the suspension
                // starts: those months are owed. The loop below skips the
                // suspended ones itself.
            } else {
                let Some(mut due) = dates::parse(loan.due()) else { return Ok(0) };
                let resume_date = until.clone().unwrap_or_else(|| limit.clone());
                let mut skipped = 0;
                while dates::format(due) < resume_date && dates::format(due) <= limit {
                    due = dates::add_months(due, 1);
                    skipped += 1;
                }
                if skipped > 0 {
                    journal.loans().set_next_due(loan.id, &dates::format(due))?;
                }
                match until.as_deref() {
                    Some(until) if dates::format(due).as_str() >= until => {
                        resume(journal, loan.id, Some(until))?;
                        loan = require_loan(journal, member_id, reference)?;
                        if !loan.is_active() {
                            return Ok(0);
                        }
                    }
                    _ => return Ok(0),
                }
            }
        }

        let position = journal.ledger().loan_position(member_id, reference)?;
        let (mut running, mut running_principal, mut running_interest) =
            (position.balance, position.principal_balance, position.interest_balance);
        let mut sim = loan.clone();
        let mode = schedule_mode(journal, &loan);
        if sim.due().trim().is_empty() {
            log::warn!("Loan {reference} has no due date; skipping catch-up.");
            return Ok(0);
        }
        let windows = loan_windows(journal, loan.id)?;
        let mut entries = Vec::new();
        let mut count = 0;
        let mut skipped = 0;

        while sim.due() <= limit.as_str() {
            let due = sim.due().to_string();
            if date_in_suspension(&due, &windows) {
                sim.next_due_date = dates::add_months_str(&due, 1);
                skipped += 1;
                continue;
            }
            // The state before this month, as a single deduction records it —
            // what deleting the month's entries returns the loan to.
            let before = LoanState::of(&sim).to_json();
            let Payment { accrual, interest: interest_pay, principal: principal_pay, total: payment } = take_month(&mut sim, mode);
            if accrual > 0.0 {
                running = priced(running + accrual, mode);
                running_interest = priced(running_interest + accrual, mode);
                entries.push(NewEntry {
                    member_id,
                    date: due.clone(),
                    event_type: event::INTEREST.into(),
                    loan_ref: reference.into(),
                    added: accrual,
                    balance: running,
                    notes: "Monthly interest".into(),
                    interest_amount: accrual,
                    principal_balance: running_principal,
                    interest_balance: running_interest,
                    previous_state: Some(before.clone()),
                    ..NewEntry::default()
                });
            }
            running = priced(running - payment, mode);
            running_principal = priced(running_principal - principal_pay, mode);
            running_interest = priced(running_interest - interest_pay, mode);
            entries.push(NewEntry {
                member_id,
                date: due.clone(),
                event_type: event::REPAYMENT.into(),
                loan_ref: reference.into(),
                deducted: payment,
                balance: running,
                notes: "Monthly deduction".into(),
                installment_amount: sim.installment,
                principal_balance: running_principal,
                interest_balance: running_interest,
                principal_portion: principal_pay,
                interest_portion: interest_pay,
                previous_state: Some(before),
                ..NewEntry::default()
            });
            sim.next_due_date = dates::add_months_str(&due, 1);
            count += 1;
            if sim.balance <= 0.0 && sim.interest_balance <= 0.0 {
                sim.status = LOAN_PAID.into();
                break;
            }
        }

        if !entries.is_empty() {
            journal.ledger().add_many(&entries)?;
            journal.loans().set_catch_up_state(
                loan.id,
                sim.balance,
                sim.interest_balance,
                sim.unearned_interest,
                sim.due(),
                &sim.status,
            )?;
            settle(journal, member_id)?;
        } else if skipped > 0 {
            // The window fell entirely inside a suspension: no deductions,
            // but the term still advances.
            journal.loans().set_next_due(loan.id, sim.due())?;
        }
        Ok(count)
    })
}

/// Deduct month by month from `from` to `to` (both `YYYY-MM-DD`), stepping
/// over suspended months — the ledger's "Auto…" deduction.
pub fn deduct_range(journal: &Journal, member_id: i64, reference: &str, from: &str, to: &str) -> Result<usize> {
    guarded(journal, member_id, reference, || {
        let Some(mut loan) = journal.loans().by_ref(member_id, reference)? else { return Ok(0) };
        if !loan.is_active() {
            return Ok(0);
        }
        let (Some(from), Some(end)) = (dates::parse(from), dates::parse(to)) else {
            return Err(Error::invalid("Choose a valid range of dates."));
        };
        let end = end.min(journal.latest_entry_date());
        // Months are deducted in order from the one due: never before it, and
        // never past it leaving it behind.
        let Some(mut current) = dates::parse(loan.due()) else {
            return Err(Error::invalid(format!("{reference} has no due date recorded.")));
        };
        if dates::month_key(&dates::format(from)) > dates::month_key(loan.due()) {
            return Err(Error::NotAllowed(vec![format!(
                "{reference} is due for {} first; its months are deducted in order from there.",
                current.format("%B %Y")
            )]));
        }
        let position = journal.ledger().loan_position(member_id, reference)?;
        let (mut running, mut running_principal, mut running_interest) =
            (position.balance, position.principal_balance, position.interest_balance);
        let mode = schedule_mode(journal, &loan);
        let mut next_due = loan.due().to_string();
        let windows = loan_windows(journal, loan.id)?;
        let mut made = 0;

        while current <= end && loan.balance > 0.0 {
            let date = dates::format(current);
            if date_in_suspension(&date, &windows) {
                current = dates::add_months(current, 1);
                next_due = dates::format(current);
                continue;
            }
            let Payment { accrual, interest: interest_pay, principal: principal_pay, total: payment } = take_month(&mut loan, mode);
            if accrual > 0.0 {
                running = priced(running + accrual, mode);
                running_interest = priced(running_interest + accrual, mode);
                journal.ledger().add(&NewEntry {
                    member_id,
                    date: date.clone(),
                    event_type: event::INTEREST.into(),
                    loan_ref: reference.into(),
                    added: accrual,
                    balance: running,
                    notes: "Monthly interest (Auto)".into(),
                    interest_amount: accrual,
                    principal_balance: running_principal,
                    interest_balance: running_interest,
                    ..NewEntry::default()
                })?;
            }
            running = priced(running - payment, mode);
            running_principal = priced(running_principal - principal_pay, mode);
            running_interest = priced(running_interest - interest_pay, mode);
            journal.ledger().add(&NewEntry {
                member_id,
                date: date.clone(),
                event_type: event::REPAYMENT.into(),
                loan_ref: reference.into(),
                deducted: payment,
                balance: running,
                notes: "Monthly deduction (Auto)".into(),
                principal_balance: running_principal,
                interest_balance: running_interest,
                principal_portion: principal_pay,
                interest_portion: interest_pay,
                ..NewEntry::default()
            })?;
            made += 1;
            current = dates::add_months(current, 1);
            next_due = dates::format(current);
        }
        let status = if loan.balance > 0.0 { LOAN_ACTIVE } else { LOAN_PAID };
        journal.loans().set_status(loan.id, loan.balance, &next_due, status, Some(loan.interest_balance), Some(loan.unearned_interest))?;
        settle(journal, member_id)?;
        Ok(made)
    })
}

/// Interest a loan was written for, less what it has charged — recomputed
/// from the ledger at the loan's own rate.
pub(crate) fn unearned_from_ledger(journal: &Journal, member_id: i64, reference: &str, rate: f64) -> Result<f64> {
    let mode = journal.settings().money_mode();
    let mut expected = 0.0;
    let mut accrued = 0.0;
    for row in journal.ledger().for_loan(member_id, reference)? {
        match row.event_type.as_str() {
            event::LOAN_ISSUED | event::TOP_UP => expected += priced(row.added * rate, mode),
            event::INTEREST => accrued += row.added,
            _ => {}
        }
    }
    Ok(priced((expected - accrued).max(0.0), mode))
}

/// Lend more on a loan and re-term it over `new_duration` months.
pub fn top_up(
    journal: &Journal,
    member_id: i64,
    reference: &str,
    amount: f64,
    new_duration: i64,
    date: Option<&str>,
) -> Result<()> {
    let mode = journal.settings().money_mode();
    let amount = priced(amount, mode);
    if !amount.is_finite() || amount <= 0.0 || new_duration < 1 {
        return Err(Error::invalid("A top-up needs an amount and a duration of at least one month."));
    }
    guarded(journal, member_id, reference, || {
        project_member(journal, member_id)?;
        let loan = require_loan(journal, member_id, reference)?;
        require_active(&loan)?;
        let previous = LoanState::of(&loan).to_json();
        let date = date.map(str::to_string).unwrap_or_else(|| dates::format(journal.today()));
        not_ahead_or_behind(journal, member_id, reference, &date, "A top-up")?;
        let rate = loan_rate(journal, &loan);

        let top_up_interest = priced(amount * rate, mode);
        let new_unearned = priced(unearned_from_ledger(journal, member_id, reference, rate)? + top_up_interest, mode);
        let new_principal = priced(loan.balance + amount, mode);
        let total_future = new_principal + new_unearned + loan.interest_balance;
        let new_installment = monthly_charge(total_future, new_duration as f64, mode);
        let new_monthly = monthly_charge(new_unearned, new_duration as f64, mode);
        let position = journal.ledger().loan_position(member_id, reference)?;
        // The schedule carries on: the next deduction falls when it was due,
        // not on the day of the top-up.
        let next_due = if loan.due() > dates::date_part(&date) { loan.due().to_string() } else { dates::date_part(&date).to_string() };

        journal.loans().set_details(
            loan.id,
            priced(new_principal + new_unearned, mode),
            new_principal,
            new_installment,
            new_monthly,
            &next_due,
            Some(new_unearned),
            None,
            None,
        )?;
        journal.loans().set_terms(loan.id, new_duration, None)?;
        journal.ledger().add(&NewEntry {
            member_id,
            date: date.clone(),
            event_type: event::TOP_UP.into(),
            loan_ref: reference.into(),
            added: amount,
            balance: priced(position.balance + amount, mode),
            notes: crate::notes::topped_up_mode(amount, top_up_interest, new_duration, mode),
            installment_amount: new_installment,
            interest_amount: new_monthly,
            principal_balance: priced(position.principal_balance + amount, mode),
            interest_balance: position.interest_balance,
            previous_state: Some(previous),
            ..NewEntry::default()
        })?;
        recalculate_default_deduction(journal, member_id)
    })
}

/// Settle a loan in full: realise its unearned interest, then pay principal
/// and all interest in one entry. Returns the amount settled.
pub fn buyoff(journal: &Journal, member_id: i64, reference: &str, date: Option<&str>) -> Result<f64> {
    guarded(journal, member_id, reference, || {
        let loan = require_loan(journal, member_id, reference)?;
        require_active(&loan)?;
        let previous = LoanState::of(&loan).to_json();
        let position = journal.ledger().loan_position(member_id, reference)?;
        let (mut balance, principal, mut interest) =
            (position.balance, position.principal_balance, position.interest_balance);
        if principal <= 0.0 && interest <= 0.0 {
            return Ok(0.0);
        }
        let date = date
            .map(str::to_string)
            .or_else(|| loan.next_due_date.clone().filter(|d| !d.is_empty()))
            .unwrap_or_else(|| dates::format(journal.today()));
        not_ahead_or_behind(journal, member_id, reference, &date, "A buy-off")?;
        // Settling ends a suspension: it lasted until the settlement, and one
        // not begun by then never applied.
        if let Some(open) = journal.loans().open_suspension(loan.id)? {
            if dates::date_part(&open.start_date) >= dates::date_part(&date) {
                journal.loans().delete_suspension(open.id)?;
            } else {
                journal.loans().close_open_suspension(loan.id, dates::date_part(&date))?;
            }
            journal.loans().clear_suspended(loan.id)?;
        }

        let mode = schedule_mode(journal, &loan);
        let future = priced(loan.unearned_interest, mode);
        if future > 0.0 {
            balance = priced(balance + future, mode);
            interest = priced(interest + future, mode);
            journal.ledger().add(&NewEntry {
                member_id,
                date: date.clone(),
                event_type: event::INTEREST.into(),
                loan_ref: reference.into(),
                added: future,
                balance,
                notes: "Remaining interest, due on settlement".into(),
                interest_amount: future,
                principal_balance: principal,
                interest_balance: interest,
                previous_state: Some(previous.clone()),
                ..NewEntry::default()
            })?;
        }
        let amount = priced(principal + interest, mode);
        journal.ledger().add(&NewEntry {
            member_id,
            date: date.clone(),
            event_type: event::BUYOFF.into(),
            loan_ref: reference.into(),
            deducted: amount,
            balance: priced(balance - amount, mode),
            notes: "Loan settled in full".into(),
            principal_portion: principal,
            interest_portion: interest,
            previous_state: Some(previous),
            ..NewEntry::default()
        })?;
        journal.loans().set_status(loan.id, 0.0, "", LOAN_PAID, Some(0.0), Some(0.0))?;
        settle(journal, member_id)?;
        Ok(amount)
    })
}

/// Delete a loan and every entry on it.
pub fn delete_loan(journal: &Journal, member_id: i64, reference: &str) -> Result<()> {
    journal.transaction(|| {
        journal.loans().delete_with_ledger(member_id, reference)?;
        settle(journal, member_id)
    })
}

/// Is this the loan's most recent repayment?
pub fn is_latest_repayment(journal: &Journal, member_id: i64, reference: &str, row_id: i64) -> Result<bool> {
    let latest: Option<i64> = journal
        .conn()
        .query_row(
            "SELECT id FROM ledger WHERE individual_id=? AND loan_id=? AND event_type='Repayment' \
             ORDER BY date DESC, id DESC LIMIT 1",
            rusqlite::params![member_id, reference],
            |r| r.get(0),
        )
        .ok();
    Ok(latest.is_none_or(|id| id == row_id))
}

/// True if the loan has top-ups or buy-offs — a plain rebuild is unsafe.
pub fn has_restructure_events(journal: &Journal, member_id: i64, reference: &str) -> Result<bool> {
    Ok(journal.ledger().count_events(member_id, reference, &[event::TOP_UP, event::BUYOFF], None, None)? > 0)
}

/// True if somebody hand-corrected a row on this loan.
pub fn has_manual_edits(journal: &Journal, member_id: i64, reference: &str) -> Result<bool> {
    let n: i64 = journal.conn().query_row(
        "SELECT COUNT(*) FROM ledger WHERE individual_id=? AND loan_id=? AND COALESCE(is_edited, 0) <> 0",
        rusqlite::params![member_id, reference],
        |r| r.get(0),
    )?;
    Ok(n > 0)
}

/// Re-derive a loan's schedule from issue, applying recorded suspensions:
/// wipe its deductions and interest, reset it to issued, and catch up again
/// to the latest deduction (or `target`). Refused for loans with top-ups,
/// buy-offs or hand edits, which a rebuild would silently overwrite.
pub fn rebuild_schedule(journal: &Journal, member_id: i64, reference: &str, target: Option<&str>) -> Result<usize> {
    journal.transaction(|| {
        let Some(loan) = journal.loans().by_ref(member_id, reference)? else { return Ok(0) };
        if has_restructure_events(journal, member_id, reference)? {
            return Err(Error::invalid("Cannot auto-rebuild a loan with top-ups or buy-offs; adjust it manually."));
        }
        if has_manual_edits(journal, member_id, reference)? {
            return Err(Error::invalid(
                "This loan has hand-edited entries, which a rebuild would replace with the scheduled \
                 amounts. Adjust the affected months manually instead.",
            ));
        }
        let last = journal.ledger().max_date(member_id, reference, event::REPAYMENT)?;
        let limit = target.map(str::to_string).or(last).unwrap_or_else(|| dates::format(journal.today()));
        journal.ledger().delete_events(member_id, reference, &[event::REPAYMENT, event::INTEREST])?;

        let unearned = round2(loan.principal * loan_rate(journal, &loan));
        let issue = journal
            .ledger()
            .min_date(member_id, reference, event::LOAN_ISSUED)?
            .unwrap_or_else(|| loan.start_date.clone());
        let issued = dates::parse(&issue).ok_or_else(|| Error::invalid("The loan has no issue date."))?;
        let next_due = if journal.settings().deduct_same_month() { issued } else { dates::add_months(issued, 1) };
        journal.loans().reset_to_issued(loan.id, loan.principal, unearned, &dates::format(next_due))?;
        project_member(journal, member_id)?;
        catch_up(journal, member_id, reference, Some(&limit))
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::members::MemberDetails;
    use crate::db::settings::USE_CENTS;
    use crate::loans::edits;

    pub(crate) fn journal_with_member() -> (Journal, i64) {
        let journal = Journal::open_in_memory().unwrap();
        let id = journal
            .members()
            .add(&MemberDetails { name: "Ann".into(), ..MemberDetails::default() })
            .unwrap();
        (journal, id)
    }

    fn cents_loan() -> (Journal, i64) {
        let (journal, ann) = journal_with_member();
        journal.set_today(dates::parse("2026-12-01").unwrap());
        journal.settings().set(USE_CENTS, "true").unwrap();
        let issued = issue(&journal, ann, 1000.05, 3, "2026-01-01", Some(0.15)).unwrap();
        assert_eq!(issued.installment, 383.36);
        let loan = require_loan(&journal, ann, "L-001").unwrap();
        assert_eq!((loan.total_amount, loan.unearned_interest, loan.monthly_interest), (1150.06, 150.01, 50.01));
        (journal, ann)
    }

    #[test]
    fn cents_quotes_round_up_only_to_the_next_cent_and_respect_the_deduction_limit() {
        assert_eq!(terms_for(1000.05, 3, 0.15).installment, 384.0);
        let mode = MoneyMode::Cents;
        assert_eq!(terms_for_mode(0.07, 7, 0.0, mode).installment, 0.01);
        assert_eq!(principal_for_deduction_mode(383.36, 3, 0.15, mode), Some(1000.07));
        assert_eq!(terms_for_mode(1000.07, 3, 0.15, mode).installment, 383.36);
        assert_eq!(terms_for_mode(1000.08, 3, 0.15, mode).installment, 383.37);
        assert_eq!(principal_for_deduction_mode(0.0, 3, 0.15, mode), None);
    }

    #[test]
    fn cents_schedules_agree_and_take_only_the_residual_in_the_final_month() {
        for method in ["single", "catch-up", "range"] {
            let (journal, ann) = cents_loan();
            match method {
                "single" => {
                    for _ in 0..3 {
                        deduct(&journal, ann, "L-001").unwrap();
                    }
                }
                "catch-up" => assert_eq!(catch_up(&journal, ann, "L-001", None).unwrap(), 3),
                _ => assert_eq!(deduct_range(&journal, ann, "L-001", "2026-02-01", "2026-12-01").unwrap(), 3),
            }
            let rows = journal.ledger().for_loan(ann, "L-001").unwrap();
            let payments: Vec<_> = rows.iter().filter(|r| r.event_type == event::REPAYMENT).map(|r| r.deducted).collect();
            let interest: Vec<_> = rows.iter().filter(|r| r.event_type == event::INTEREST).map(|r| r.added).collect();
            assert_eq!(payments, [383.36, 383.36, 383.34], "{method}");
            assert_eq!(interest, [50.01, 50.01, 49.99], "{method}");
            let loan = require_loan(&journal, ann, "L-001").unwrap();
            assert_eq!((loan.balance, loan.interest_balance, loan.unearned_interest), (0.0, 0.0, 0.0));
            assert_eq!(loan.status, LOAN_PAID);
        }
    }

    #[test]
    fn cents_switch_does_not_reprice_an_existing_schedule_or_create_an_extra_month() {
        let (journal, ann) = journal_with_member();
        journal.set_today(dates::parse("2026-12-01").unwrap());
        issue(&journal, ann, 1000.05, 3, "2026-01-01", Some(0.15)).unwrap();
        let original = require_loan(&journal, ann, "L-001").unwrap();
        journal.settings().set(USE_CENTS, "true").unwrap();
        issue(&journal, ann, 0.07, 7, "2026-01-01", Some(0.0)).unwrap();
        assert_eq!(require_loan(&journal, ann, "L-001").unwrap(), original);
        journal.settings().set(USE_CENTS, "false").unwrap();
        assert_eq!(catch_up(&journal, ann, "L-002", None).unwrap(), 7);
        assert_eq!(require_loan(&journal, ann, "L-002").unwrap().status, LOAN_PAID);
    }

    #[test]
    fn cents_top_up_and_correction_price_each_advance_once() {
        let (journal, ann) = cents_loan();
        deduct(&journal, ann, "L-001").unwrap();
        top_up(&journal, ann, "L-001", 100.03, 4, Some("2026-03-01")).unwrap();
        let loan = require_loan(&journal, ann, "L-001").unwrap();
        assert_eq!((loan.installment, loan.monthly_interest, loan.unearned_interest), (220.44, 28.75, 115.0));
        let rows = journal.ledger().for_loan(ann, "L-001").unwrap();
        let id = rows.iter().find(|r| r.event_type == event::TOP_UP).unwrap().id;
        edits::edit_top_up(&journal, ann, id, "2026-03-01", 100.04, 5, "Corrected").unwrap();
        let loan = require_loan(&journal, ann, "L-001").unwrap();
        assert_eq!((loan.installment, loan.monthly_interest, loan.unearned_interest), (176.35, 23.01, 115.01));
        assert_eq!(loan.total_amount, 881.75);
        let corrected = journal.ledger().get(id).unwrap().unwrap();
        assert_eq!((corrected.installment_amount, corrected.interest_amount), (176.35, 23.01));
        assert_eq!(buyoff(&journal, ann, "L-001", None).unwrap(), 881.75);
    }

    #[test]
    fn cents_repayment_edit_reterms_the_loan_without_losing_interest() {
        let (journal, ann) = cents_loan();
        deduct(&journal, ann, "L-001").unwrap();
        let id = journal.ledger().for_loan(ann, "L-001").unwrap().last().unwrap().id;
        edits::change_repayment(&journal, ann, id, 300.01, "Changed").unwrap();
        let loan = require_loan(&journal, ann, "L-001").unwrap();
        assert_eq!((loan.installment, loan.monthly_interest, loan.unearned_interest), (300.01, 37.51, 112.5));
        assert_eq!(catch_up(&journal, ann, "L-001", None).unwrap(), 3);
        let rows = journal.ledger().for_loan(ann, "L-001").unwrap();
        assert_eq!(rows.last().unwrap().deducted, 250.03);
        assert_eq!(require_loan(&journal, ann, "L-001").unwrap().status, LOAN_PAID);
    }

    #[test]
    fn a_deleted_loans_number_is_not_given_out_again() {
        let (journal, ann) = journal_with_member();
        issue(&journal, ann, 10000.0, 10, "2026-01-01", Some(0.15)).unwrap();
        delete_loan(&journal, ann, "L-001").unwrap();
        issue(&journal, ann, 20000.0, 10, "2026-02-01", Some(0.15)).unwrap();
        assert!(journal.loans().by_ref(ann, "L-001").unwrap().is_none());
        assert_eq!(journal.loans().by_ref(ann, "L-002").unwrap().unwrap().principal, 20000.0);
        // The newest loan's number is kept back too.
        delete_loan(&journal, ann, "L-002").unwrap();
        assert_eq!(journal.loans().next_reference(ann).unwrap(), "L-003");
        // Numbers are each member's own.
        let ben = journal.members().add(&MemberDetails { name: "Ben".into(), ..MemberDetails::default() }).unwrap();
        assert_eq!(journal.loans().next_reference(ben).unwrap(), "L-001");
    }

    #[test]
    fn the_principal_calculator_never_overshoots_the_deduction() {
        // 2,300 over 11 months at 15%: 1.x's answer.
        assert_eq!(principal_for_deduction(2300.0, 11, 0.15), Some(22000.0));
        assert!(terms_for(22000.0, 11, 0.15).installment <= 2300.0);
        assert!(terms_for(22001.0, 11, 0.15).installment > 2300.0 || terms_for(22002.0, 11, 0.15).installment > 2300.0);
        assert_eq!(principal_for_deduction(5750.0, 20, 0.15), Some(100000.0));
        assert_eq!(principal_for_deduction(0.0, 12, 0.15), None);
        assert_eq!(principal_for_deduction(1000.0, 0, 0.15), None);
    }

    #[test]
    fn issuing_writes_the_terms_and_opens_at_its_own_principal() {
        let (journal, ann) = journal_with_member();
        issue(&journal, ann, 50000.0, 10, "2026-01-01", Some(0.15)).unwrap();
        let second = issue(&journal, ann, 100000.0, 20, "2025-12-01", Some(0.15)).unwrap();
        assert_eq!(second.reference, "L-002");
        assert_eq!(second.installment, 5750.0);
        let issued = journal.ledger().for_loan(ann, "L-002").unwrap();
        assert_eq!((issued[0].balance, issued[0].principal_balance), (100000.0, 100000.0));
        let loan = journal.loans().by_ref(ann, "L-002").unwrap().unwrap();
        assert_eq!((loan.monthly_interest, loan.unearned_interest), (750.0, 15000.0));
        assert_eq!(loan.due(), "2026-01-01");
        assert_eq!(journal.members().get(ann).unwrap().unwrap().default_deduction, 5750.0 + 5750.0);
    }

    #[test]
    fn catch_up_matches_the_worked_example() {
        let (journal, ann) = journal_with_member();
        issue(&journal, ann, 100000.0, 20, "2026-01-01", Some(0.15)).unwrap();
        assert_eq!(catch_up(&journal, ann, "L-001", Some("2026-06-01")).unwrap(), 5);
        let loan = journal.loans().by_ref(ann, "L-001").unwrap().unwrap();
        assert_eq!((loan.balance, loan.unearned_interest, loan.due()), (75000.0, 11250.0, "2026-07-01"));
    }

    #[test]
    fn a_single_deduction_settles_interest_first() {
        let (journal, ann) = journal_with_member();
        issue(&journal, ann, 100000.0, 20, "2026-01-01", Some(0.15)).unwrap();
        deduct(&journal, ann, "L-001").unwrap();
        let rows = journal.ledger().for_loan(ann, "L-001").unwrap();
        let repayment = rows.iter().find(|r| r.event_type == event::REPAYMENT).unwrap();
        assert_eq!((repayment.interest_portion, repayment.principal_portion), (750.0, 5000.0));
        assert_eq!(journal.loans().by_ref(ann, "L-001").unwrap().unwrap().due(), "2026-03-01");
    }

    #[test]
    fn a_buyoff_settles_principal_and_all_interest() {
        let (journal, ann) = journal_with_member();
        issue(&journal, ann, 100000.0, 20, "2026-01-01", Some(0.15)).unwrap();
        catch_up(&journal, ann, "L-001", Some("2026-03-01")).unwrap();
        let paid = buyoff(&journal, ann, "L-001", None).unwrap();
        assert_eq!(paid, 90000.0 + 13500.0);
        assert_eq!(journal.loans().by_ref(ann, "L-001").unwrap().unwrap().status, LOAN_PAID);
    }

    #[test]
    fn a_top_up_reterms_the_loan_at_its_own_rate() {
        let (journal, ann) = journal_with_member();
        issue(&journal, ann, 100000.0, 20, "2026-01-01", Some(0.0)).unwrap();
        catch_up(&journal, ann, "L-001", Some("2026-03-01")).unwrap();
        top_up(&journal, ann, "L-001", 20000.0, 10, Some("2026-04-01")).unwrap();
        let loan = journal.loans().by_ref(ann, "L-001").unwrap().unwrap();
        // An interest-free loan stays interest-free when topped up.
        assert_eq!((loan.balance, loan.unearned_interest, loan.installment), (110000.0, 0.0, 11000.0));
    }

    #[test]
    fn a_catch_up_for_a_member_who_left_is_refused() {
        let (journal, ann) = journal_with_member();
        issue(&journal, ann, 1000.0, 2, "2026-01-01", Some(0.15)).unwrap();
        journal.members().set_status(ann, "Retired", Some("2026-01-15")).unwrap();
        assert!(matches!(catch_up(&journal, ann, "L-001", Some("2026-03-01")), Err(Error::NotAllowed(_))));
    }
}
