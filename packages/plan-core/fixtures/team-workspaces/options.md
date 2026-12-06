# Tenancy

## A · Row-level tenancy <!-- nautink:item o1 -->
Status: chosen, see ADR-012
- Pro: one schema, cheap to run
- Con: every query needs `team_id`

## B · Schema per team <!-- nautink:item o2 -->
Status: rejected
- Pro: strong isolation
- Con: migrations run once per team
