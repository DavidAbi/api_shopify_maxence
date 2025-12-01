# 🚀 Guide d'Implémentation des Corrections Prioritaires

Ce guide vous accompagne étape par étape pour implémenter les corrections les plus importantes identifiées dans l'audit.

## 📋 Table des Matières

1. [Phase 1: Sécurité Critique](#phase-1-sécurité-critique)
2. [Phase 2: Tests](#phase-2-tests)
3. [Phase 3: Architecture](#phase-3-architecture)
4. [Phase 4: DevOps](#phase-4-devops)

---

## Phase 1: Sécurité Critique (1-2 jours)

### 1.1 Externaliser les Secrets

**Problème:** Secret Shopify exposé dans `docker-compose.yml`

**Solution:**

```bash
# 1. Créer le fichier .env
cat > .env << 'EOF'
NODE_ENV=production
PORT=3000
SHOPIFY_CLIENT_SECRET=hush_hush_ceci_est_un_secret_test
DB_HOST=postgres
DB_PORT=5432
DB_NAME=loyalty_db
DB_USER=loyalty_user
DB_PASSWORD=loyalty_password
REDIS_HOST=redis
REDIS_PORT=6379
EOF

# 2. Ajouter .env au .gitignore (déjà fait)
echo ".env" >> .gitignore

# 3. Créer .env.example pour les autres développeurs
cp .env .env.example
# Modifier .env.example pour remplacer les vraies valeurs par des exemples
```

**Modifier `docker-compose.yml`:**

```yaml
# docker-compose.yml
services:
  api:
    env_file:
      - .env
    # Ou utiliser:
    environment:
      NODE_ENV: ${NODE_ENV:-production}
      PORT: ${PORT:-3000}
      SHOPIFY_CLIENT_SECRET: ${SHOPIFY_CLIENT_SECRET}
      DB_HOST: postgres
      DB_PORT: 5432
      DB_NAME: loyalty_db
      DB_USER: ${DB_USER}
      DB_PASSWORD: ${DB_PASSWORD}
      REDIS_HOST: redis
      REDIS_PORT: 6379
```

### 1.2 Ajouter la Validation des Inputs

**Installation:**

```bash
npm install express-validator
npm install --save-dev @types/express-validator
```

**Créer le fichier `src/middleware/validation.ts`:**

```typescript
import { body, param, validationResult } from 'express-validator';
import { Request, Response, NextFunction } from 'express';

export const validate = (req: Request, res: Response, next: NextFunction): void => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({
      error: 'Validation error',
      details: errors.array(),
    });
    return;
  }
  next();
};

// Validation pour le webhook
export const validateWebhookOrder = [
  body('id').isInt().withMessage('Order ID must be an integer'),
  body('email').isEmail().normalizeEmail().withMessage('Invalid email format'),
  body('total_price').isDecimal().withMessage('Total price must be a decimal number'),
  body('currency').isLength({ min: 3, max: 3 }).withMessage('Currency must be 3 characters'),
  validate,
];

// Validation pour l'email dans les paramètres
export const validateEmailParam = [
  param('email').isEmail().normalizeEmail().withMessage('Invalid email format'),
  validate,
];
```

**Modifier `src/index.ts`:**

```typescript
import { validateWebhookOrder, validateEmailParam } from './middleware/validation';

// Appliquer la validation
app.post('/webhooks/orders/create',
  verifyShopifyWebhook,
  validateWebhookOrder,  // <-- Ajouter ici
  async (req: Request, res: Response) => {
    // Le code existant
  }
);

app.get('/customers/:email/balance',
  validateEmailParam,  // <-- Ajouter ici
  async (req: Request, res: Response) => {
    // Le code existant
  }
);
```

### 1.3 Implémenter Rate Limiting

**Installation:**

```bash
npm install express-rate-limit
```

**Créer `src/middleware/rateLimiter.ts`:**

```typescript
import rateLimit from 'express-rate-limit';

// Rate limiter pour les webhooks (plus strict)
export const webhookLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // 100 requêtes par IP
  message: {
    error: 'Too many webhook requests',
    message: 'Please try again later',
  },
  standardHeaders: true,
  legacyHeaders: false,
  // Clé personnalisée pour identifier les requêtes
  keyGenerator: (req) => {
    return req.ip || 'unknown';
  },
});

// Rate limiter pour les API publiques (moins strict)
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  message: {
    error: 'Too many requests',
    message: 'Please try again later',
  },
});
```

**Modifier `src/index.ts`:**

```typescript
import { webhookLimiter, apiLimiter } from './middleware/rateLimiter';

// Appliquer le rate limiting
app.use('/webhooks', webhookLimiter);
app.use('/customers', apiLimiter);
```

### 1.4 Ajouter Helmet pour les Headers de Sécurité

**Installation:**

```bash
npm install helmet
```

**Modifier `src/index.ts`:**

```typescript
import helmet from 'helmet';

// Ajouter helmet en début d'application
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", 'data:', 'https:'],
    },
  },
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true,
  },
}));

app.use(express.json({
  verify: (req: any, res: any, buf: any, encoding: any) => {
    req.rawBody = buf.toString('utf8');
  }
}));
```

### 1.5 Améliorer le Logging

**Installation:**

```bash
npm install winston
npm install --save-dev @types/winston
```

**Créer `src/config/logger.ts`:**

```typescript
import winston from 'winston';

const logLevel = process.env.LOG_LEVEL || 'info';
const isProduction = process.env.NODE_ENV === 'production';

// Format personnalisé
const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.splat(),
  winston.format.json()
);

// Console format pour development
const consoleFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    return `${timestamp} [${level}]: ${message} ${
      Object.keys(meta).length ? JSON.stringify(meta, null, 2) : ''
    }`;
  })
);

// Créer le logger
export const logger = winston.createLogger({
  level: logLevel,
  format: logFormat,
  defaultMeta: { service: 'shopify-loyalty-api' },
  transports: [
    // Écrire dans les fichiers en production
    ...(isProduction
      ? [
          new winston.transports.File({ filename: 'logs/error.log', level: 'error' }),
          new winston.transports.File({ filename: 'logs/combined.log' }),
        ]
      : []),
    // Console pour development
    new winston.transports.Console({
      format: isProduction ? logFormat : consoleFormat,
    }),
  ],
});

// Redirection des console.log vers winston
export const redirectConsoleToWinston = (): void => {
  console.log = (...args: any[]) => logger.info(args.join(' '));
  console.error = (...args: any[]) => logger.error(args.join(' '));
  console.warn = (...args: any[]) => logger.warn(args.join(' '));
  console.info = (...args: any[]) => logger.info(args.join(' '));
  console.debug = (...args: any[]) => logger.debug(args.join(' '));
};
```

**Utiliser dans `src/index.ts`:**

```typescript
import { logger, redirectConsoleToWinston } from './config/logger';

// Rediriger console vers winston
if (process.env.NODE_ENV === 'production') {
  redirectConsoleToWinston();
}

// Remplacer console.log par logger
logger.info('[STARTUP] Initializing PostgreSQL...');
logger.info(`[STARTUP] Serveur démarré sur le port ${PORT}`);
```

---

## Phase 2: Tests (3-5 jours)

### 2.1 Setup Jest

**Installation:**

```bash
npm install --save-dev jest @types/jest ts-jest
npm install --save-dev supertest @types/supertest
```

**Configuration:** Le fichier `jest.config.js` est déjà créé (voir ci-dessus)

### 2.2 Tests Unitaires - Exemple complet

**Fichier `tests/unit/services/loyaltyService.test.ts`:**

```typescript
import { Pool } from 'pg';
import { addPointsToCustomer, getCustomerBalance } from '../../../src/services/loyaltyService';

// Mock du pool PostgreSQL
jest.mock('../../../src/config/database', () => ({
  pool: {
    connect: jest.fn(),
  },
}));

describe('LoyaltyService', () => {
  let mockClient: any;
  let mockPool: any;

  beforeEach(() => {
    // Créer un mock client
    mockClient = {
      query: jest.fn(),
      release: jest.fn(),
    };

    // Mock du pool
    mockPool = require('../../../src/config/database').pool;
    mockPool.connect.mockResolvedValue(mockClient);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('addPointsToCustomer', () => {
    it('should add points for EUR currency', async () => {
      const orderData = {
        id: 123,
        email: 'test@example.com',
        total_price: '50.00',
        currency: 'EUR',
      };

      // Mock des réponses de base de données
      mockClient.query
        .mockResolvedValueOnce(undefined) // BEGIN
        .mockResolvedValueOnce({ rows: [{ id: 1, shopify_id: 123 }] }) // SELECT customer
        .mockResolvedValueOnce({ rows: [] }) // Check transaction
        .mockResolvedValueOnce({ rows: [{ points_balance: 50 }] }) // UPDATE customer
        .mockResolvedValueOnce({ rows: [{ id: 1 }] }) // INSERT transaction
        .mockResolvedValueOnce(undefined); // COMMIT

      const result = await addPointsToCustomer(orderData);

      expect(result.success).toBe(true);
      expect(result.newBalance).toBe(50);
      expect(mockClient.query).toHaveBeenCalledWith('BEGIN ISOLATION LEVEL SERIALIZABLE');
      expect(mockClient.query).toHaveBeenCalledWith('COMMIT');
      expect(mockClient.release).toHaveBeenCalled();
    });

    it('should reject non-EUR currency', async () => {
      const orderData = {
        id: 124,
        email: 'test@example.com',
        total_price: '100.00',
        currency: 'USD',
      };

      mockClient.query
        .mockResolvedValueOnce(undefined) // BEGIN
        .mockResolvedValueOnce(undefined); // ROLLBACK

      const result = await addPointsToCustomer(orderData);

      expect(result.success).toBe(false);
      expect(mockClient.query).toHaveBeenCalledWith('ROLLBACK');
    });

    it('should detect duplicate transactions', async () => {
      const orderData = {
        id: 125,
        email: 'test@example.com',
        total_price: '25.00',
        currency: 'EUR',
      };

      mockClient.query
        .mockResolvedValueOnce(undefined) // BEGIN
        .mockResolvedValueOnce({ rows: [{ id: 1, shopify_id: 125 }] }) // SELECT customer
        .mockResolvedValueOnce({ rows: [{ id: 1 }] }) // Check transaction (exists)
        .mockResolvedValueOnce(undefined); // ROLLBACK

      const result = await addPointsToCustomer(orderData);

      expect(result.success).toBe(false);
      expect(mockClient.query).toHaveBeenCalledWith('ROLLBACK');
    });

    it('should handle database errors and rollback', async () => {
      const orderData = {
        id: 126,
        email: 'test@example.com',
        total_price: '30.00',
        currency: 'EUR',
      };

      mockClient.query
        .mockResolvedValueOnce(undefined) // BEGIN
        .mockRejectedValueOnce(new Error('Database error')); // SELECT fails

      await expect(addPointsToCustomer(orderData)).rejects.toThrow('Database error');
      expect(mockClient.query).toHaveBeenCalledWith('ROLLBACK');
      expect(mockClient.release).toHaveBeenCalled();
    });
  });
});
```

### 2.3 Tests d'Intégration

**Fichier `tests/integration/database.test.ts`:**

```typescript
import { Pool } from 'pg';
import { initializeDatabase } from '../../src/config/database';

// Utiliser une vraie base de données de test
const testPool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'loyalty_db_test',
  user: process.env.DB_USER || 'loyalty_user',
  password: process.env.DB_PASSWORD || 'loyalty_password',
});

describe('Database Integration', () => {
  beforeAll(async () => {
    await initializeDatabase();
  });

  afterAll(async () => {
    await testPool.end();
  });

  it('should create tables successfully', async () => {
    const result = await testPool.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public'
    `);

    const tableNames = result.rows.map(row => row.table_name);
    expect(tableNames).toContain('customers');
    expect(tableNames).toContain('transactions');
  });

  it('should create indexes successfully', async () => {
    const result = await testPool.query(`
      SELECT indexname 
      FROM pg_indexes 
      WHERE schemaname = 'public'
    `);

    const indexNames = result.rows.map(row => row.indexname);
    expect(indexNames).toContain('idx_customers_email');
    expect(indexNames).toContain('idx_transactions_hash');
  });
});
```

### 2.4 Tests E2E

**Fichier `tests/e2e/webhooks.test.ts`:**

```typescript
import request from 'supertest';
import crypto from 'crypto';

const API_URL = process.env.API_URL || 'http://localhost:3000';
const SHOPIFY_SECRET = process.env.SHOPIFY_CLIENT_SECRET || 'test_secret';

const generateHmac = (body: string): string => {
  return crypto
    .createHmac('sha256', SHOPIFY_SECRET)
    .update(body, 'utf8')
    .digest('base64');
};

describe('Webhooks E2E', () => {
  it('should accept valid webhook with HMAC', async () => {
    const orderData = {
      id: 999001,
      email: 'e2e@test.com',
      total_price: '10.00',
      currency: 'EUR',
    };

    const body = JSON.stringify(orderData);
    const hmac = generateHmac(body);

    const response = await request(API_URL)
      .post('/webhooks/orders/create')
      .set('Content-Type', 'application/json')
      .set('X-Shopify-Hmac-Sha256', hmac)
      .send(orderData);

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('queued');
  });

  it('should reject webhook without HMAC', async () => {
    const orderData = {
      id: 999002,
      email: 'e2e@test.com',
      total_price: '10.00',
      currency: 'EUR',
    };

    const response = await request(API_URL)
      .post('/webhooks/orders/create')
      .set('Content-Type', 'application/json')
      .send(orderData);

    expect(response.status).toBe(401);
  });

  it('should deduplicate identical webhooks', async () => {
    const orderData = {
      id: 999003,
      email: 'e2e@test.com',
      total_price: '20.00',
      currency: 'EUR',
    };

    const body = JSON.stringify(orderData);
    const hmac = generateHmac(body);

    // Premier envoi
    const response1 = await request(API_URL)
      .post('/webhooks/orders/create')
      .set('Content-Type', 'application/json')
      .set('X-Shopify-Hmac-Sha256', hmac)
      .send(orderData);

    expect(response1.status).toBe(200);
    expect(response1.body.status).toBe('queued');

    // Deuxième envoi (dupliqué)
    const response2 = await request(API_URL)
      .post('/webhooks/orders/create')
      .set('Content-Type', 'application/json')
      .set('X-Shopify-Hmac-Sha256', hmac)
      .send(orderData);

    expect(response2.status).toBe(200);
    expect(response2.body.status).toBe('already_processed');
  });
});
```

---

## Phase 3: Architecture (5-7 jours)

### 3.1 Séparer Worker et API

**Structure proposée:**

```
src/
├── api/
│   ├── index.ts          # Express app
│   ├── routes/
│   └── middleware/
├── worker/
│   ├── index.ts          # Worker process
│   └── processors/
└── shared/
    ├── config/
    ├── models/
    └── services/
```

**Fichier `src/worker/index.ts`:**

```typescript
import dotenv from 'dotenv';
import { initializeDatabase } from '../shared/config/database';
import { initializeRedis } from '../shared/config/redis';
import { startWorker } from './processors/webhookProcessor';
import { logger } from '../shared/config/logger';

dotenv.config();

const startWorkerService = async (): Promise<void> => {
  try {
    logger.info('[WORKER] Initializing database...');
    await initializeDatabase();

    logger.info('[WORKER] Initializing Redis...');
    await initializeRedis();

    logger.info('[WORKER] Starting webhook processor...');
    await startWorker(1000);

    logger.info('[WORKER] Worker service started successfully');
  } catch (error) {
    logger.error('[WORKER] Failed to start worker:', error);
    process.exit(1);
  }
};

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('[WORKER] SIGTERM received, shutting down...');
  process.exit(0);
});

process.on('SIGINT', () => {
  logger.info('[WORKER] SIGINT received, shutting down...');
  process.exit(0);
});

startWorkerService();
```

**Modifier `docker-compose.yml`:**

```yaml
services:
  # Service API (sans worker)
  api:
    build:
      context: .
      dockerfile: Dockerfile.api
    container_name: shopify-loyalty-api
    command: npm run start:api
    # ... reste de la config

  # Service Worker (séparé)
  worker:
    build:
      context: .
      dockerfile: Dockerfile.worker
    container_name: shopify-loyalty-worker
    command: npm run start:worker
    environment:
      NODE_ENV: production
      DB_HOST: postgres
      DB_PORT: 5432
      DB_NAME: loyalty_db
      DB_USER: ${DB_USER}
      DB_PASSWORD: ${DB_PASSWORD}
      REDIS_HOST: redis
      REDIS_PORT: 6379
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
    networks:
      - shopify-loyalty
    restart: unless-stopped
```

**Ajouter dans `package.json`:**

```json
{
  "scripts": {
    "start:api": "node dist/api/index.js",
    "start:worker": "node dist/worker/index.js",
    "dev:api": "ts-node src/api/index.ts",
    "dev:worker": "ts-node src/worker/index.ts"
  }
}
```

### 3.2 Implémenter Retry avec Exponential Backoff

**Créer `src/worker/utils/retry.ts`:**

```typescript
export interface RetryOptions {
  maxRetries: number;
  initialDelay: number;
  maxDelay: number;
  backoffFactor: number;
}

export const defaultRetryOptions: RetryOptions = {
  maxRetries: 5,
  initialDelay: 1000, // 1 seconde
  maxDelay: 60000, // 1 minute
  backoffFactor: 2,
};

export async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  options: Partial<RetryOptions> = {}
): Promise<T> {
  const opts = { ...defaultRetryOptions, ...options };
  let lastError: Error | undefined;

  for (let attempt = 0; attempt <= opts.maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error as Error;

      if (attempt < opts.maxRetries) {
        const delay = Math.min(
          opts.initialDelay * Math.pow(opts.backoffFactor, attempt),
          opts.maxDelay
        );

        logger.warn(
          `Retry attempt ${attempt + 1}/${opts.maxRetries} after ${delay}ms`,
          { error: lastError.message }
        );

        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }

  throw lastError;
}
```

**Utiliser dans `webhookProcessor.ts`:**

```typescript
import { retryWithBackoff } from '../utils/retry';

const processWebhook = async (webhookData: string, webhookId: string): Promise<void> => {
  try {
    await retryWithBackoff(
      async () => {
        const orderData: OrderData = JSON.parse(webhookData);
        return await addPointsToCustomer(orderData);
      },
      {
        maxRetries: 3,
        initialDelay: 1000,
      }
    );

    await markWebhookProcessed(webhookId);
    logger.info('[WORKER] Webhook processed successfully', { webhookId });
  } catch (error) {
    logger.error('[WORKER] Failed to process webhook after retries', {
      webhookId,
      error: (error as Error).message,
    });

    // Move to dead-letter queue
    await moveToDeadLetterQueue(webhookData, webhookId);
  }
};
```

---

## Phase 4: DevOps (2-3 jours)

### 4.1 GitHub Actions CI/CD

**Créer `.github/workflows/ci.yml`:**

```yaml
name: CI/CD Pipeline

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main, develop]

jobs:
  lint:
    name: Lint Code
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      
      - name: Setup Node.js
        uses: actions/setup-node@v3
        with:
          node-version: '18'
          cache: 'npm'
      
      - name: Install dependencies
        run: npm ci
      
      - name: Run ESLint
        run: npm run lint
      
      - name: Run Prettier check
        run: npm run format:check

  test:
    name: Run Tests
    runs-on: ubuntu-latest
    
    services:
      postgres:
        image: postgres:15-alpine
        env:
          POSTGRES_DB: loyalty_db_test
          POSTGRES_USER: loyalty_user
          POSTGRES_PASSWORD: loyalty_password
        ports:
          - 5432:5432
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
      
      redis:
        image: redis:7-alpine
        ports:
          - 6379:6379
        options: >-
          --health-cmd "redis-cli ping"
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
    
    steps:
      - uses: actions/checkout@v3
      
      - name: Setup Node.js
        uses: actions/setup-node@v3
        with:
          node-version: '18'
          cache: 'npm'
      
      - name: Install dependencies
        run: npm ci
      
      - name: Run unit tests
        run: npm run test:unit
        env:
          DB_HOST: localhost
          DB_PORT: 5432
          DB_NAME: loyalty_db_test
          DB_USER: loyalty_user
          DB_PASSWORD: loyalty_password
          REDIS_HOST: localhost
          REDIS_PORT: 6379
      
      - name: Run integration tests
        run: npm run test:integration
        env:
          DB_HOST: localhost
          REDIS_HOST: localhost
      
      - name: Generate coverage report
        run: npm run test:coverage
      
      - name: Upload coverage to Codecov
        uses: codecov/codecov-action@v3
        with:
          files: ./coverage/lcov.info

  build:
    name: Build Docker Image
    runs-on: ubuntu-latest
    needs: [lint, test]
    
    steps:
      - uses: actions/checkout@v3
      
      - name: Set up Docker Buildx
        uses: docker/setup-buildx-action@v2
      
      - name: Build Docker image
        uses: docker/build-push-action@v4
        with:
          context: .
          push: false
          tags: shopify-loyalty-api:${{ github.sha }}
          cache-from: type=gha
          cache-to: type=gha,mode=max

  security:
    name: Security Scan
    runs-on: ubuntu-latest
    
    steps:
      - uses: actions/checkout@v3
      
      - name: Run npm audit
        run: npm audit --audit-level=moderate
      
      - name: Run Trivy vulnerability scanner
        uses: aquasecurity/trivy-action@master
        with:
          scan-type: 'fs'
          scan-ref: '.'
          format: 'sarif'
          output: 'trivy-results.sarif'
      
      - name: Upload Trivy results to GitHub Security
        uses: github/codeql-action/upload-sarif@v2
        with:
          sarif_file: 'trivy-results.sarif'
```

### 4.2 Dockerfile Optimisé

**Créer `Dockerfile.optimized`:**

```dockerfile
# Stage 1: Builder
FROM node:18-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies (including dev for build)
RUN npm ci

# Copy source code
COPY . .

# Build TypeScript
RUN npm run build

# Remove dev dependencies
RUN npm prune --production

# Stage 2: Runtime
FROM node:18-alpine AS runtime

# Install dumb-init for proper signal handling
RUN apk add --no-cache dumb-init

# Create non-root user
RUN addgroup -g 1001 -S nodejs && adduser -S nodejs -u 1001

WORKDIR /app

# Copy built application
COPY --from=builder --chown=nodejs:nodejs /app/dist ./dist
COPY --from=builder --chown=nodejs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nodejs:nodejs /app/package*.json ./

# Switch to non-root user
USER nodejs

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/health', (r) => {process.exit(r.statusCode === 200 ? 0 : 1)})"

# Use dumb-init to handle signals properly
ENTRYPOINT ["dumb-init", "--"]

# Start application
CMD ["node", "dist/index.js"]
```

---

## 🎯 Résumé et Prochaines Étapes

### Ce qui a été fait
✅ Fichiers de configuration créés (.env.example, jest.config.js, etc.)  
✅ Guide d'implémentation détaillé  
✅ Exemples de code pour toutes les corrections  
✅ Structure de tests complète  
✅ Documentation de sécurité  
✅ Guide de contribution  

### Ordre d'implémentation recommandé

1. **Jour 1:** Sécurité de base (secrets, validation, rate limiting)
2. **Jour 2:** Helmet, logging, tests unitaires setup
3. **Jour 3-4:** Écrire tous les tests unitaires
4. **Jour 5:** Tests d'intégration et E2E
5. **Jour 6-7:** Séparer worker de l'API
6. **Jour 8:** CI/CD et Docker optimisé
7. **Jour 9:** Review et documentation finale

### Vérification finale

```bash
# Avant de merger
npm run lint          # Pas d'erreurs
npm test              # 80%+ coverage
npm run build         # Build successful
docker-compose up     # Tous les services démarrent
npm run test:e2e      # Tests E2E passent
```

---

**Bonne chance avec l'implémentation! 🚀**

Pour toute question, référez-vous à l'audit complet dans `AUDIT_REPORT.md`.
