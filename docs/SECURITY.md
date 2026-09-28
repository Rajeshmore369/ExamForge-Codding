# Security & Privacy Checklist

- [ ] Tenant isolation tests for every company-scoped endpoint
- [ ] Password hashing with Argon2id or approved equivalent
- [ ] Secret codes generated with cryptographic randomness and stored hashed
- [ ] Secret code single-use/expiry enforcement
- [ ] Exam timing enforced server-side
- [ ] No candidate source code execution in API process
- [ ] Sandbox network disabled
- [ ] Resource quotas enforced
- [ ] S3 evidence private by default
- [ ] Signed, expiring evidence URLs
- [ ] Data retention policy for video/audio/evidence
- [ ] Candidate consent and privacy notice
- [ ] Audit logging
- [ ] Rate limiting and abuse protection
- [ ] Dependency and container scanning
- [ ] Backup/restore test
- [ ] Production secrets in AWS Secrets Manager
