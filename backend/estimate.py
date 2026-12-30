"""Illustrative resident individual ordinary-income comparison for FY 2023-25."""
NEW_BANDS = {
    "2023-24": [(0, 0), (300000, 5), (600000, 10), (900000, 15), (1200000, 20), (1500000, 30)],
    "2024-25": [(0, 0), (300000, 5), (700000, 10), (1000000, 15), (1200000, 20), (1500000, 30)],
    "2025-26": [(0, 0), (400000, 5), (800000, 10), (1200000, 15), (1600000, 20),
                (2000000, 25), (2400000, 30)],
}


def estimate(result, income, fy, age, new):
    bands = NEW_BANDS[fy] if new else [(0, 0), (300000 if age >= 60 else 250000, 5),
                                       (500000, 20), (1000000, 30)]
    if not new and age >= 80:
        bands.pop(1)

    def progressive(value):
        tax = 0
        for low, rate in reversed(bands):
            if value > low:
                tax += (value - low) * rate / 100
                value = low
        return tax

    result.gross_total_income = result.net_taxable_income = income
    result.tax_payable = progressive(income)
    limit = (1200000 if fy == "2025-26" else 700000) if new else 500000
    if income <= limit:
        result.rebate_87a = result.tax_payable
    elif new:
        result.rebate_87a = max(0, result.tax_payable - (income - limit))
    tax = result.tax_after_rebate = result.tax_payable - result.rebate_87a
    prior = 0
    for threshold, percent in [(5000000, 10), (10000000, 15), (20000000, 25), (50000000, 37)]:
        if income <= threshold or (new and percent == 37):
            break
        ceiling = progressive(threshold) * (1 + prior / 100) + income - threshold
        result.surcharge = max(0, min(tax * percent / 100, ceiling - tax))
        prior = percent
    result.cess = round((tax + result.surcharge) * 0.04, 2)
    result.total_tax_liability = round(tax + result.surcharge + result.cess, 2)
    return bands
