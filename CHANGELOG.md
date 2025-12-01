# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Complete security audit report
- Configuration files for testing (Jest)
- ESLint and Prettier configuration
- GitHub Actions CI/CD workflows
- Security scanning with Trivy and CodeQL
- Contributing guidelines
- Security policy documentation
- Implementation guide for priority fixes

### Security
- Recommendations for externalizing secrets
- Input validation guidelines
- Rate limiting recommendations
- Helmet security headers suggestions

### Documentation
- Comprehensive audit report
- Security best practices
- Testing strategy and examples
- Architecture improvement suggestions

## [1.0.0] - 2025-12-01

### Added
- Initial release of Shopify Loyalty API
- Webhook endpoint for order creation
- HMAC SHA256 verification for Shopify webhooks
- PostgreSQL database for customer and transaction storage
- Redis queue for webhook processing
- Background worker for asynchronous processing
- Customer balance query endpoint
- Race condition protection with SERIALIZABLE transactions
- Webhook deduplication with Redis (24h TTL)
- Docker and Docker Compose setup
- Health check endpoint
- Basic test suite

### Features
- **Point System:** 1€ = 1 point
- **Currency Support:** EUR only
- **Deduplication:** Prevents duplicate webhook processing
- **Concurrency:** Handles 50+ simultaneous requests
- **Docker:** Fully containerized with PostgreSQL and Redis

### Technical
- TypeScript with strict mode
- Express.js REST API
- PostgreSQL 15 with connection pooling
- Redis 7 for queue management
- Dockerfile with multi-stage build
- Docker Compose orchestration

## Version History

### [1.0.0] - December 1, 2025
- 🎉 Initial public release
- ✅ Core functionality implemented
- ⚠️ Security audit completed
- 📝 Documentation added

---

## Migration Guide

### From Pre-Release to 1.0.0

No migration needed for first release.

### Future Migrations

Migration guides will be provided for breaking changes.

---

## Support

For questions or issues:
- 📖 Check the [README](README.md)
- 🐛 Open an [issue](https://github.com/your-repo/issues)
- 💬 Join our community discussions

---

## Contributors

Thanks to all contributors who helped make this project possible!

- **Max-glbt** - Initial work and development
- **Claude (Sonnet 4.5)** - Security audit and documentation

---

*For unreleased changes, see [Unreleased](#unreleased) section above.*
