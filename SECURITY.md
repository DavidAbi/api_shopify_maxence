# 🔒 Security Policy

## Supported Versions

| Version | Supported          |
| ------- | ------------------ |
| 1.0.x   | :white_check_mark: |

## Reporting a Vulnerability

If you discover a security vulnerability, please follow these steps:

1. **DO NOT** open a public issue
2. Email the security team at: security@example.com
3. Include:
   - Description of the vulnerability
   - Steps to reproduce
   - Potential impact
   - Suggested fix (if any)

We will respond within 48 hours and work with you to address the issue.

## Security Best Practices

### For Contributors

1. **Never commit secrets**
   - Use `.env` files (in `.gitignore`)
   - Use environment variables
   - Use secret management tools (AWS Secrets Manager, HashiCorp Vault)

2. **Validate all inputs**
   - Use `express-validator` for request validation
   - Sanitize user inputs
   - Never trust client data

3. **Use parameterized queries**
   - Always use `$1, $2` placeholders in SQL
   - Never concatenate SQL strings with user input

4. **Keep dependencies updated**
   - Run `npm audit` regularly
   - Enable Dependabot
   - Review security advisories

5. **Follow principle of least privilege**
   - Database users should have minimal permissions
   - API keys should have minimal scopes
   - Use separate credentials for dev/prod

### For Deployment

1. **Use HTTPS in production**
   - Never serve API over HTTP
   - Use TLS 1.2 or higher
   - Implement HSTS headers

2. **Enable rate limiting**
   - Prevent DDoS attacks
   - Limit webhook endpoints
   - Monitor suspicious activity

3. **Implement proper logging**
   - Log security events
   - Never log sensitive data (passwords, tokens)
   - Set up alerts for suspicious activity

4. **Regular security audits**
   - Run security scans
   - Perform penetration testing
   - Review access logs

## Known Security Considerations

### HMAC Verification
- Webhooks MUST include valid HMAC signature
- Uses SHA256 with timing-safe comparison
- Rejects requests with missing or invalid signatures

### Race Condition Protection
- SERIALIZABLE transaction isolation
- Redis-based deduplication (24h TTL)
- Prevents double-spending of loyalty points

### Database Security
- Prepared statements prevent SQL injection
- Connection pooling with timeout
- No sensitive data in logs

### Rate Limiting
⚠️ **TODO:** Not yet implemented
- Recommended: 100 requests per 15 minutes per IP
- Critical for webhook endpoints

### Input Validation
⚠️ **TODO:** Not yet implemented
- Email validation needed
- Amount validation needed
- Currency validation needed

## Security Checklist for Production

- [ ] Secrets externalized from code
- [ ] HTTPS/TLS enabled
- [ ] Rate limiting configured
- [ ] Input validation implemented
- [ ] Security headers (helmet) added
- [ ] Error messages sanitized
- [ ] Logging configured (no sensitive data)
- [ ] Database credentials rotated
- [ ] Monitoring and alerting enabled
- [ ] Backup strategy implemented
- [ ] Incident response plan documented

## Third-Party Security

### Dependencies with Known Vulnerabilities
Run `npm audit` to check current status:

```bash
npm audit
npm audit fix
```

### Dependency Review
- express: Web framework (widely used, mature)
- pg: PostgreSQL client (official, maintained)
- redis: Redis client (official, maintained)
- dotenv: Environment variables (simple, secure)

## Security Headers

Recommended headers (to be implemented):

```typescript
// Using helmet
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
    },
  },
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true,
  },
}));
```

## Incident Response

In case of a security incident:

1. **Contain**: Isolate affected systems
2. **Assess**: Determine scope and impact
3. **Notify**: Inform affected parties
4. **Remediate**: Fix the vulnerability
5. **Review**: Post-mortem analysis
6. **Improve**: Update security measures

## Contact

Security Team: security@example.com  
PGP Key: [Link to public key]

---

*Last updated: December 1, 2025*
