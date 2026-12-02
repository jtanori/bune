# ADR-025: Optional Modules and Extension Contracts
- **Status:** Accepted
- **Context:** Capabilities like AI-generated deliverables or reviews must not introduce mandatory dependencies for the core template.
- **Decision:** Feature-flagged modules (`MODULE_GENERATED_DELIVERABLES=false`) with documented extension interfaces.
- **Consequences:** Core template remains lightweight; optional capabilities are activated only when required.
