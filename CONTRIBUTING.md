# Contributing to Shopify Loyalty API

First off, thank you for considering contributing to this project! 🎉

## Table of Contents

- [Code of Conduct](#code-of-conduct)
- [Getting Started](#getting-started)
- [Development Workflow](#development-workflow)
- [Coding Standards](#coding-standards)
- [Testing](#testing)
- [Pull Request Process](#pull-request-process)
- [Security](#security)

## Code of Conduct

This project adheres to a code of conduct. By participating, you are expected to uphold this code.

- Be respectful and inclusive
- Accept constructive criticism
- Focus on what is best for the community
- Show empathy towards others

## Getting Started

### Prerequisites

- Node.js 18 or higher
- Docker Desktop
- Git
- A code editor (VS Code recommended)

### Local Development Setup

1. **Fork and clone the repository**

```bash
git clone https://github.com/your-username/api-shopify-loyalty.git
cd api-shopify-loyalty
```

2. **Install dependencies**

```bash
npm install
```

3. **Set up environment variables**

```bash
cp .env.example .env
# Edit .env with your local configuration
```

4. **Start the development environment**

```bash
docker-compose up -d
npm run dev
```

5. **Verify the setup**

```bash
curl http://localhost:3000/health
```

## Development Workflow

### Branch Naming Convention

- `feature/` - New features (e.g., `feature/add-customer-tiers`)
- `fix/` - Bug fixes (e.g., `fix/race-condition-points`)
- `docs/` - Documentation updates (e.g., `docs/update-readme`)
- `refactor/` - Code refactoring (e.g., `refactor/loyalty-service`)
- `test/` - Test additions or updates (e.g., `test/add-unit-tests`)

### Commit Message Format

We follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <subject>

<body>

<footer>
```

**Types:**
- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation changes
- `style`: Code style changes (formatting, etc.)
- `refactor`: Code refactoring
- `test`: Adding or updating tests
- `chore`: Maintenance tasks

**Examples:**

```bash
feat(loyalty): add customer tier system

Implement bronze, silver, and gold tiers based on points balance.
Each tier provides different reward multipliers.

Closes #123
```

```bash
fix(webhooks): prevent duplicate point allocation

Use Redis-based deduplication with 24h TTL to prevent
processing the same webhook multiple times.

Fixes #456
```

## Coding Standards

### TypeScript

- Use TypeScript strict mode
- Avoid `any` types (use `unknown` if necessary)
- Define interfaces for all data structures
- Use explicit return types for functions

**Good:**
```typescript
interface OrderData {
  id: number;
  email: string;
  total_price: string;
  currency: string;
}

async function processOrder(order: OrderData): Promise<void> {
  // Implementation
}
```

**Bad:**
```typescript
async function processOrder(order: any) {
  // Implementation
}
```

### Code Style

We use Prettier and ESLint:

```bash
# Format code
npm run format

# Lint code
npm run lint

# Auto-fix linting issues
npm run lint:fix
```

### Naming Conventions

- **Variables/Functions:** camelCase (`getUserBalance`, `orderId`)
- **Classes/Interfaces:** PascalCase (`OrderData`, `LoyaltyService`)
- **Constants:** UPPER_SNAKE_CASE (`WEBHOOK_QUEUE_KEY`, `MAX_RETRIES`)
- **Files:** camelCase for code, kebab-case for configs (`loyaltyService.ts`, `docker-compose.yml`)

### Documentation

- Add JSDoc comments for public functions
- Include usage examples for complex functions
- Keep comments up-to-date with code changes

```typescript
/**
 * Adds loyalty points to a customer based on order amount.
 * 
 * @param orderData - The Shopify order data containing customer and amount info
 * @returns The new points balance and transaction ID
 * @throws {Error} If currency is not EUR or database transaction fails
 * 
 * @example
 * ```typescript
 * const result = await addPointsToCustomer({
 *   id: 123,
 *   email: 'customer@example.com',
 *   total_price: '50.00',
 *   currency: 'EUR'
 * });
 * console.log(result.newBalance); // 50
 * ```
 */
export async function addPointsToCustomer(
  orderData: OrderData
): Promise<PointsResult> {
  // Implementation
}
```

## Testing

### Running Tests

```bash
# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

# Run tests with coverage
npm run test:coverage

# Run E2E tests
npm run test:e2e
```

### Writing Tests

- Write tests for all new features
- Maintain at least 80% code coverage
- Use descriptive test names
- Follow AAA pattern (Arrange, Act, Assert)

**Example:**

```typescript
describe('addPointsToCustomer', () => {
  describe('when order currency is EUR', () => {
    it('should add points equal to order amount in euros', async () => {
      // Arrange
      const orderData = {
        id: 123,
        email: 'test@example.com',
        total_price: '25.50',
        currency: 'EUR',
      };

      // Act
      const result = await addPointsToCustomer(orderData);

      // Assert
      expect(result.success).toBe(true);
      expect(result.pointsAdded).toBe(25);
    });
  });

  describe('when order currency is not EUR', () => {
    it('should reject the order and return success=false', async () => {
      // Arrange
      const orderData = {
        id: 124,
        email: 'test@example.com',
        total_price: '25.50',
        currency: 'USD',
      };

      // Act
      const result = await addPointsToCustomer(orderData);

      // Assert
      expect(result.success).toBe(false);
    });
  });
});
```

## Pull Request Process

### Before Submitting

1. **Update your branch**
   ```bash
   git checkout main
   git pull origin main
   git checkout your-branch
   git rebase main
   ```

2. **Run all checks**
   ```bash
   npm run lint
   npm test
   npm run build
   ```

3. **Update documentation**
   - Update README if needed
   - Add/update JSDoc comments
   - Update CHANGELOG.md

### PR Template

When creating a pull request, include:

```markdown
## Description
Brief description of changes

## Type of Change
- [ ] Bug fix
- [ ] New feature
- [ ] Breaking change
- [ ] Documentation update

## Testing
- [ ] Unit tests pass
- [ ] Integration tests pass
- [ ] Manual testing completed

## Checklist
- [ ] Code follows style guidelines
- [ ] Self-review completed
- [ ] Comments added for complex code
- [ ] Documentation updated
- [ ] No new warnings generated
- [ ] Tests added/updated
- [ ] All tests pass

## Related Issues
Closes #123
Relates to #456

## Screenshots (if applicable)
```

### Review Process

1. At least one maintainer approval required
2. All CI checks must pass
3. No merge conflicts
4. Code coverage maintained or improved

### After Merge

- Delete your branch
- Update local main branch
- Close related issues

## Security

- **Never commit secrets or API keys**
- Review [SECURITY.md](SECURITY.md) before contributing
- Report security vulnerabilities privately to security@example.com

## Project Structure

```
api-shopify-loyalty/
├── src/
│   ├── config/          # Configuration (DB, Redis)
│   ├── security/        # Security middleware
│   ├── services/        # Business logic
│   └── index.ts         # Entry point
├── tests/
│   ├── unit/           # Unit tests
│   ├── integration/    # Integration tests
│   └── e2e/            # End-to-end tests
├── scripts/            # Utility scripts
└── docs/               # Additional documentation
```

## Getting Help

- 📖 Check the [README](README.md) for project overview
- 🔍 Search existing [issues](https://github.com/your-repo/issues)
- 💬 Join our [Discord/Slack] community
- 📧 Email: support@example.com

## Recognition

Contributors will be recognized in:
- README.md contributors section
- Release notes
- Project documentation

## License

By contributing, you agree that your contributions will be licensed under the MIT License.

---

Thank you for contributing! 🚀
