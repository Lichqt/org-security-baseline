# OWASP ASVS 5.0 — security verification record

| Field | Value |
|---|---|
| Standard | OWASP ASVS 5.0.0 |
| Target level | **{{LEVEL}}** |
| Security owner | _name_ |
| Last full audit | _date, revision, auditor (for example the `asvs-baseline:agent-asvs` skill plus a human review)_ |

## Scope

- In scope: _source folders, database migrations, infrastructure and CI config_
- Out of scope: _vendored code, generated code_

## Requirements that do not apply

List each N/A requirement with a one-line reason (for example "V17 WebRTC: the app uses no WebRTC").

| ID | Reason |
|---|---|

## Security documents

Keep these up to date in the same change as the code they describe. Create the ones that apply:

- Authorization matrix: roles, entry points, record and field rules [8.1.1, 8.1.2]
- Input validation rules [2.1.1, 2.1.2] and business limits [2.1.3]
- Upload types and limits [5.1.1]
- Authentication pathways and throttling [6.1.1, 6.1.3], session timeouts [7.1.1, 7.1.2]
- Data classification and retention [14.1.1, 14.1.2]
- Communications and outbound hosts [13.1.1], crypto inventory and key lifecycle [11.1.1, 11.1.2]
- Dependency remediation time frames and SBOM [15.1.1, 15.1.2], resource-heavy features [15.1.3]
- Logging inventory [16.1.1]

## Accepted risks

| ID | Risk | Owner | Review date |
|---|---|---|---|
