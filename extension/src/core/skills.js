// A fixed list of tools and skills that show up in analytics, data and product job descriptions.
// Used to compare a role's description with the resume. Users can add their own in Settings.
const S = [
  ["SQL", "sql|t-sql|pl/sql|postgres(?:ql)?|mysql|sql server"], ["Python", "python"], ["R", null], ["pandas", "pandas"], ["NumPy", "numpy"],
  ["scikit-learn", "scikit-learn|sklearn"], ["Spark", "spark|pyspark"], ["Excel", "excel|spreadsheets?"], ["Google Sheets", "google sheets"],
  ["Tableau", "tableau"], ["Power BI", "power ?bi"], ["Looker", "looker(?! studio)|lookml"], ["Looker Studio", "looker studio|data studio"],
  ["Metabase", "metabase"], ["Superset", "superset"], ["Mode", "mode analytics"], ["Qlik", "qlik(?:view| sense)?"],
  ["dbt", "dbt"], ["Airflow", "airflow"], ["BigQuery", "big ?query"], ["Snowflake", "snowflake"], ["Redshift", "redshift"], ["Databricks", "databricks"],
  ["ClickHouse", "clickhouse"], ["Kafka", "kafka"], ["AWS", "aws|amazon web services"], ["GCP", "gcp|google cloud"], ["Azure", "azure"],
  ["ETL", "etl|elt|data pipelines?"], ["Data modelling", "data model(?:l)?ing|dimensional model(?:l)?ing|star schema"], ["Data warehouse", "data ?warehous(?:e|ing)|data ?lake(?:house)?"],
  ["A/B testing", "a/b test(?:s|ing)?|ab test(?:s|ing)?|split test(?:s|ing)?|experimentation|controlled experiments?"],
  ["Statistics", "statistic(?:s|al)|hypothesis test(?:s|ing)?|significance testing"], ["Regression", "regression"], ["Causal inference", "causal inference|causal impact|diff(?:erence)?-in-diff(?:erences)?|propensity"],
  ["Forecasting", "forecast(?:s|ing)?|time series"], ["Machine learning", "machine learning|ml models?"], ["Segmentation", "segmentation|clustering"],
  ["Cohort analysis", "cohorts?(?: analysis)?"], ["Funnel analysis", "funnels?"], ["Retention", "retention|churn"], ["LTV", "ltv|clv|lifetime value"],
  ["Product analytics", "product analytics"], ["Amplitude", "amplitude"], ["Mixpanel", "mixpanel"], ["Google Analytics", "google analytics|ga4"],
  ["Dashboards", "dashboards?"], ["KPIs", "kpis?|okrs?|metrics frameworks?"], ["Stakeholder management", "stakeholders?"],
  ["Fraud", "fraud|anti-fraud"], ["Risk", "risk analytics|credit risk|risk models?|risk management"], ["AML / KYC", "aml|kyc|anti-money laundering|transaction monitoring"],
  ["Payments", "payments?"], ["Fintech", "fintech"], ["E-commerce", "e-?commerce|marketplaces?"], ["SaaS", "saas|b2b software"], ["Pricing", "pricing"],
  ["Marketing analytics", "marketing analytics|attribution|mmm|marketing mix"], ["CRM", "crm|salesforce|hubspot"], ["Git", "git|github|gitlab"],
  ["Jupyter", "jupyter|notebooks"], ["Hex", "hex\\.tech"], ["Jira", "jira"], ["Storytelling", "storytelling|data stories"],
];
const LB = "(?<![\\p{L}\\p{N}])", RB = "(?![\\p{L}\\p{N}])";
const RULES = S.map(([name, src]) => [name, src ? new RegExp(`${LB}(?:${src})${RB}`, "iu")
  // the language R: a capital R on its own, next to other tools ("R, Python", "Python or R", "in R"), never R&D
  : /(?<![\p{L}\p{N}&])R(?![\p{L}\p{N}&])(?=\s*(?:,|\/|\)|and\b|or\b|\.|;|$))|(?:\bin|\bPython,?\s*(?:or|and)?|\bSQL,?\s*(?:or|and)?)\s+R(?![\p{L}\p{N}&])/u]);

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function extractSkills(text, extra = []) {
  const t = String(text || "");
  const out = RULES.filter(([, re]) => re.test(t)).map(([n]) => n);
  for (const e of extra.map((x) => String(x).trim()).filter(Boolean)) {
    if (out.includes(e)) continue;
    if (new RegExp(`${LB}${esc(e)}${RB}`, "iu").test(t)) out.push(e);
  }
  return out;
}
export const SKILL_NAMES = S.map(([n]) => n);
