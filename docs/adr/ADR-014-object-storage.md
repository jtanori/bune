# ADR-014: Object Storage Adapter
- **Status:** Accepted
- **Context:** Private deliverables and public product media need storage abstraction.
- **Decision:** S3-compatible storage adapter (MinIO locally, AWS S3 / Cloudflare R2 in production) with signed URL generation.
- **Consequences:** Uniform file storage API with private access controls.
