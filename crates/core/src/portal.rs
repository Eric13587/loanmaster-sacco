//! A deliberately small, read-only projection of one member. Never serialize
//! Member, Statement or a raw journal row directly to the member portal.
use crate::{
    Error, Journal, Result, dates,
    db::model::{Fund, event},
    notes, statements,
};
use chrono::Datelike;
use serde_json::{Value, json};

fn cents(amount: f64) -> Result<i64> {
    let n = (amount * 100.0).round();
    if !n.is_finite() || n.abs() > 9_007_199_254_740_991.0 {
        return Err(Error::invalid("Invalid or oversized portal amount."));
    }
    Ok(n as i64)
}

/// The twelve calendar months ending today, including today's postings.
/// Closing figures include the entire ledger up to that cutoff.
pub fn snapshot(j: &Journal, member_id: i64) -> Result<Value> {
    j.transaction(|| {
        let person = j.members().get(member_id)?.ok_or(Error::MemberNotFound(member_id))?;
        if !person.is_active() {
            return Err(Error::invalid("An inactive member cannot be published."));
        }
        let today = j.today();
        let from = dates::format(dates::add_months(today.with_day(1).unwrap(), -11));
        let through = dates::format(today);
        let s = statements::prepare(j,member_id,&from,&through,&Default::default())?;
        let mut entries = vec![];
        let mut christmas = 0_i64;
        let mut benevolent = 0_i64;
        for (fund,kind) in [(Fund::Savings,"savings"),(Fund::Christmas,"christmas"),(Fund::Benevolent,"benevolent")] {
            for r in j.funds().rows(fund, member_id, None, None)? {
                let date = dates::date_part(&r.date);
                if date > through.as_str() { continue; }
                let amount = cents(r.signed())?;
                if fund == Fund::Christmas {
                    christmas = christmas.checked_add(amount).ok_or_else(|| Error::invalid("Fund overflow."))?;
                } else if fund == Fund::Benevolent && r.transaction_type == fund.credit() {
                    // Payouts come from the pool. They do not reduce personal contributions.
                    benevolent = benevolent.checked_add(amount).ok_or_else(|| Error::invalid("Fund overflow."))?;
                }
                if date >= from.as_str() {
                    if !fund.types().contains(&r.transaction_type.as_str()) {
                        return Err(Error::invalid("Unrecognised fund entry."));
                    }
                    entries.push(json!({"date":date,"account":kind,"type":r.transaction_type,"amount":amount}));
                }
            }
        }
        // The printable loan columns round up to whole shillings. Use posted
        // amounts for the activity feed so partial payments retain their cents.
        for r in j.ledger().for_member(member_id)? {
            let date = dates::date_part(&r.date);
            if date < from.as_str() || date > through.as_str() { continue; }
            let amount = match r.event_type.as_str() {
                event::REPAYMENT | event::BUYOFF => r.deducted,
                event::INTEREST => r.interest_amount,
                event::LOAN_ISSUED | event::TOP_UP | event::RESTRUCTURE => r.added,
                _ => return Err(Error::invalid("Unrecognised loan entry.")),
            };
            entries.push(json!({"date":date,"account":"loans","type":notes::loan_entry(&r.event_type),
                "ref": r.loan_ref,"amount":cents(amount)?}));
        }
        entries.sort_by(|a,b| b["date"].as_str().cmp(&a["date"].as_str()));
        let mut loans = vec![];
        for loan in j.loans().active_for_member(member_id)? {
            if dates::date_part(&loan.start_date) > through.as_str() { continue; }
            loans.push(json!({"ref":loan.reference,"instalment":cents(loan.installment)?,
                "due":loan.next_due_date.as_deref().map(dates::date_part).filter(|s| !s.is_empty()),
                "paused":loan.is_suspended}));
        }
        Ok(json!({
            "version":1, "name":person.name, "from":from, "through":through,
            "savings":cents(s.savings_balance)?, "net":cents(s.net_outstanding)?,
            "gross":cents(s.gross_outstanding)?, "christmas":christmas,
            "benevolent":benevolent, "loans":loans, "entries":entries
        }))
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{db::members::MemberDetails, loans::service};

    #[test]
    fn projections_exclude_other_people_private_fields_and_future_postings() {
        let j = Journal::open_in_memory().unwrap();
        j.set_today(dates::parse("2026-04-30").unwrap());
        let ann = j
            .members()
            .add(&MemberDetails {
                name: "Ann".into(),
                phone: "SECRET phone".into(),
                email: "SECRET@example.invalid".into(),
                id_no: "SECRET ID".into(),
                pf_no: "SECRET PF".into(),
                ..Default::default()
            })
            .unwrap();
        let other = j
            .members()
            .add(&MemberDetails {
                name: "SECRET".into(),
                ..Default::default()
            })
            .unwrap();
        for (id, fund, day, kind, value) in [
            (other, Fund::Savings, "2026-03-01", "Deposit", 9999.0),
            (ann, Fund::Savings, "2025-04-01", "Deposit", 800.01),
            (ann, Fund::Savings, "2026-03-02", "Withdrawal", 100.02),
            (ann, Fund::Savings, "2026-05-01", "Deposit", 200.0),
            (ann, Fund::Christmas, "2026-03-01", "Deposit", 3000.5),
            (ann, Fund::Christmas, "2026-04-01", "Withdrawal", 0.25),
            (ann, Fund::Benevolent, "2026-03-01", "Contribution", 50.0),
            (ann, Fund::Benevolent, "2026-04-01", "Withdrawal", 5000.0),
        ] {
            j.funds()
                .add(fund, id, day, kind, value, "SECRET note", None)
                .unwrap();
        }
        service::issue(&j, ann, 100000.0, 20, "2026-01-01", Some(0.15)).unwrap();
        service::catch_up(&j, ann, "L-001", Some("2026-04-01")).unwrap();
        let v = snapshot(&j, ann).unwrap();
        assert!(!v.to_string().contains("SECRET"));
        assert_eq!(v["savings"], 69999);
        assert_eq!(v["christmas"], 300025);
        assert_eq!(v["benevolent"], 5000);
        assert_eq!(v["net"], 8500000);
        assert_eq!(v["gross"], 9775000);
        assert_eq!(v["loans"][0]["instalment"], 575000);
        assert_eq!(v["from"], "2025-05-01");
        assert_eq!(
            v["entries"]
                .as_array()
                .unwrap()
                .iter()
                .filter(|e| e["account"] == "savings")
                .count(),
            1
        );
        j.conn().execute("UPDATE individuals SET employment_status='Retired', is_retired=1, retired_date='2026-04-30' WHERE id=?",[ann]).unwrap();
        assert!(snapshot(&j, ann).is_err());
        assert!(snapshot(&j, 99999).is_err());
    }
}
