CREATE TABLE shortlist.match_budget (
    month_start date NOT NULL,
    provider text NOT NULL CHECK (provider IN ('mock','openai')),
    used_micros integer NOT NULL CHECK (used_micros BETWEEN 0 AND 5000000),
    PRIMARY KEY (month_start, provider)
);
