# Audit Complet du Code - API Shopify Loyalty

**Date:** $(date)  
**Projet:** API Shopify Loyalty  
**Version:** 1.0.0

---

## 📋 Table des Matières

1. [Résumé Exécutif](#résumé-exécutif)
2. [Sécurité](#sécurité)
3. [Architecture & Design](#architecture--design)
4. [Gestion d'Erreurs](#gestion-derreurs)
5. [Performance & Scalabilité](#performance--scalabilité)
6. [Code Quality](#code-quality)
7. [Configuration & Déploiement](#configuration--déploiement)
8. [Tests](#tests)
9. [Documentation](#documentation)
10. [Recommandations Prioritaires](#recommandations-prioritaires)

---

## 🔍 Résumé Exécutif

### Points Forts ✅
- Architecture bien structurée avec séparation des responsabilités
- Utilisation de transactions SERIALIZABLE pour éviter les race conditions
- Vérification HMAC pour la sécurité des webhooks
- Système de déduplication avec Redis
- Health check endpoint

### Points Critiques ⚠️
- **CRITIQUE:** Secret Shopify hardcodé dans docker-compose.yml
- **CRITIQUE:** Bug dans `addPointsToCustomer` - utilise `orderId` au lieu de `shopifyId` pour créer un client
- **CRITIQUE:** Pas de gestion de reconnexion Redis en cas de déconnexion
- **ÉLEVÉ:** Pas de rate limiting sur les endpoints
- **ÉLEVÉ:** Pas de logging structuré (pas de Winston/Pino)
- **ÉLEVÉ:** Pas de monitoring/observabilité

### Score Global: 6.5/10

---

## 🔒 Sécurité

### ❌ CRITIQUE: Secrets Hardcodés

**Fichier:** `docker-compose.yml:45`
```yaml
SHOPIFY_CLIENT_SECRET: hush_hush_ceci_est_un_secret_test
```

**Problème:** Le secret Shopify est hardcodé dans le fichier docker-compose.yml, ce qui est une faille de sécurité majeure.

**Impact:** 
- Le secret peut être commité dans Git
- Toute personne ayant accès au repo peut falsifier des webhooks
- Non conforme aux bonnes pratiques de sécurité

**Recommandation:**
```yaml
SHOPIFY_CLIENT_SECRET: ${SHOPIFY_CLIENT_SECRET}
```
Et utiliser un fichier `.env` qui n'est pas versionné.

---

### ⚠️ ÉLEVÉ: Pas de Rate Limiting

**Fichier:** `src/index.ts`

**Problème:** Aucun rate limiting n'est implémenté sur les endpoints, permettant des attaques par déni de service (DoS).

**Impact:**
- Possibilité de surcharger l'API avec des requêtes massives
- Consommation excessive de ressources Redis/PostgreSQL
- Pas de protection contre les bots

**Recommandation:**
```typescript
import rateLimit from 'express-rate-limit';

const webhookLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100 // 100 requêtes par fenêtre
});

app.post('/webhooks/orders/create', webhookLimiter, verifyShopifyWebhook, ...);
```

---

### ⚠️ ÉLEVÉ: Validation d'Entrée Insuffisante

**Fichier:** `src/index.ts:24`

**Problème:** Pas de validation stricte des données du webhook avant traitement.

**Exemples de risques:**
- Email invalide
- `total_price` négatif ou non numérique
- `order_id` manquant ou invalide

**Recommandation:**
```typescript
import { z } from 'zod';

const OrderSchema = z.object({
  id: z.number().positive(),
  email: z.string().email(),
  total_price: z.string().regex(/^\d+\.\d{2}$/),
  currency: z.string().length(3)
});
```

---

### ✅ BON: Vérification HMAC

**Fichier:** `src/security/hmacVerification.ts`

**Points positifs:**
- Utilisation de `crypto.timingSafeEqual` pour éviter les timing attacks
- Vérification du raw body correctement
- Gestion d'erreurs appropriée

**Amélioration suggérée:**
- Ajouter des logs de sécurité pour les tentatives d'authentification échouées
- Implémenter un système d'alertes pour les échecs répétés

---

### ⚠️ MOYEN: Pas de HTTPS Enforcement

**Problème:** Aucune vérification que les requêtes arrivent en HTTPS en production.

**Recommandation:**
```typescript
if (process.env.NODE_ENV === 'production') {
  app.use((req, res, next) => {
    if (req.header('x-forwarded-proto') !== 'https') {
      return res.status(403).json({ error: 'HTTPS required' });
    }
    next();
  });
}
```

---

## 🏗️ Architecture & Design

### ✅ BON: Séparation des Responsabilités

L'architecture est bien organisée:
- `config/` pour la configuration
- `security/` pour la sécurité
- `services/` pour la logique métier

### ❌ CRITIQUE: Bug dans `addPointsToCustomer`

**Fichier:** `src/services/loyaltyService.ts:114`

**Problème:**
```typescript
const insertResult = await client.query(
  `INSERT INTO customers (email, shopify_id, points_balance)
   VALUES ($1, $2, 0)
   RETURNING id, shopify_id`,
  [email, orderId]  // ❌ BUG: devrait être shopifyId, pas orderId
);
```

**Impact:** 
- Les nouveaux clients créés dans cette branche auront un `shopify_id` incorrect
- Incohérence des données
- Problèmes potentiels de déduplication

**Correction:**
```typescript
// Il faut extraire shopify_id depuis orderData
// Mais orderData ne contient pas shopify_id directement!
// Il faut soit:
// 1. Modifier l'interface OrderData pour inclure customer.id ou customer.shopify_id
// 2. Ou utiliser getOrCreateCustomer avant addPointsToCustomer
```

**Note:** Il semble y avoir une incohérence dans le design - `addPointsToCustomer` ne reçoit pas le `shopify_id` du client, seulement l'email.

---

### ⚠️ ÉLEVÉ: Duplication de Logique

**Fichier:** `src/services/loyaltyService.ts`

**Problème:** La fonction `getOrCreateCustomer` existe mais n'est pas utilisée dans `addPointsToCustomer`, qui duplique la logique de création de client.

**Recommandation:** Refactoriser pour utiliser `getOrCreateCustomer`:
```typescript
export const addPointsToCustomer = async (
  orderData: OrderData
): Promise<{ success: boolean; newBalance: number; transactionId?: number }> => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
    
    // Utiliser getOrCreateCustomer (mais il faut passer shopify_id)
    // Ou modifier l'interface OrderData
    ...
  }
}
```

---

### ⚠️ MOYEN: Gestion de la Queue Redis

**Fichier:** `src/services/webhookWorker.ts`

**Problème:** 
- Pas de gestion d'erreurs pour les échecs de connexion Redis
- Le worker ne gère pas les cas où Redis est indisponible
- Pas de mécanisme de backoff exponentiel pour les retries

**Recommandation:**
```typescript
let retryCount = 0;
const MAX_RETRIES = 5;

while (isWorkerRunning) {
  try {
    const webhookData = await dequeueWebhook();
    retryCount = 0; // Reset on success
    ...
  } catch (error) {
    if (error.message.includes('Redis')) {
      retryCount++;
      if (retryCount >= MAX_RETRIES) {
        console.error('[WORKER] Redis unavailable, stopping worker');
        stopWorker();
        break;
      }
      await new Promise(resolve => 
        setTimeout(resolve, Math.pow(2, retryCount) * 1000)
      );
    }
  }
}
```

---

## 🚨 Gestion d'Erreurs

### ⚠️ ÉLEVÉ: Erreurs Non Typées

**Problème:** Utilisation extensive de `(error as Error)` sans vérification de type.

**Exemple:** `src/index.ts:53`
```typescript
message: (error as Error).message
```

**Recommandation:**
```typescript
const getErrorMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return 'Unknown error';
};
```

---

### ⚠️ MOYEN: Pas de Gestion des Erreurs PostgreSQL

**Fichier:** `src/config/database.ts`

**Problème:** 
- Pas de gestion spécifique des erreurs de connexion
- Pas de retry automatique
- Pas de health check pour la connexion

**Recommandation:**
```typescript
pool.on('error', (err: Error) => {
  console.error('[DATABASE] Unexpected pool error:', err);
  // Ajouter alerting/monitoring ici
});

// Ajouter une fonction de health check
export const checkDatabaseHealth = async (): Promise<boolean> => {
  try {
    const client = await pool.connect();
    await client.query('SELECT 1');
    client.release();
    return true;
  } catch {
    return false;
  }
};
```

---

### ⚠️ MOYEN: Worker Sans Gestion d'Erreurs Robuste

**Fichier:** `src/services/webhookWorker.ts:70-75`

**Problème:** En cas d'erreur, le webhook est re-enqueued sans limite, ce qui peut créer une boucle infinie.

**Recommandation:**
```typescript
interface WebhookWithRetries {
  data: string;
  retries: number;
}

const MAX_RETRIES = 3;

// Stocker le nombre de retries avec le webhook
// Ou utiliser une dead letter queue après MAX_RETRIES
```

---

## ⚡ Performance & Scalabilité

### ⚠️ ÉLEVÉ: Pas de Connection Pooling Configuré

**Fichier:** `src/config/database.ts:6`

**Problème:** Le pool PostgreSQL utilise les valeurs par défaut.

**Recommandation:**
```typescript
const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'loyalty_db',
  user: process.env.DB_USER || 'loyalty_user',
  password: process.env.DB_PASSWORD || 'loyalty_password',
  max: 20, // Nombre max de connexions
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});
```

---

### ⚠️ MOYEN: Polling au Lieu d'Event-Driven

**Fichier:** `src/services/webhookWorker.ts:58`

**Problème:** Le worker utilise un polling toutes les secondes au lieu d'utiliser Redis Pub/Sub ou BLPOP (blocking pop).

**Impact:**
- Latence inutile (jusqu'à 1 seconde)
- Consommation CPU même quand la queue est vide

**Recommandation:**
```typescript
// Utiliser BLPOP (blocking left pop) au lieu de LPOP
export const dequeueWebhook = async (timeout: number = 5): Promise<string | null> => {
  const client = getRedisClient();
  const result = await client.blPop(
    { key: WEBHOOK_QUEUE_KEY, timeout },
    5 // timeout en secondes
  );
  return result?.element || null;
};
```

---

### ✅ BON: Isolation SERIALIZABLE

**Fichier:** `src/services/loyaltyService.ts:33,80`

**Points positifs:**
- Utilisation de transactions SERIALIZABLE pour éviter les race conditions
- Bonne pratique pour garantir la cohérence des données

---

### ⚠️ MOYEN: Pas de Cache pour les Requêtes de Lecture

**Problème:** Les endpoints GET `/customers` et `/customers/:email/balance` ne sont pas mis en cache.

**Recommandation:**
```typescript
import { getRedisClient } from '../config/redis';

export const getCustomerBalance = async (
  email: string
): Promise<CustomerBalance | null> => {
  // Vérifier le cache Redis d'abord
  const cacheKey = `customer:balance:${email}`;
  const cached = await getRedisClient().get(cacheKey);
  if (cached) {
    return JSON.parse(cached);
  }
  
  // Sinon, requête DB et mettre en cache
  const result = await pool.query(...);
  if (result.rows.length > 0) {
    await getRedisClient().setEx(cacheKey, 300, JSON.stringify(result.rows[0]));
  }
  return result.rows[0] || null;
};
```

---

## 📝 Code Quality

### ⚠️ MOYEN: Types Any Utilisés

**Fichier:** `src/index.ts:15,22,59,86,106`

**Problème:** Utilisation de `any` au lieu de types stricts.

**Exemples:**
```typescript
app.use(express.json({
  verify: (req: any, res: any, buf: any, encoding: any) => {
```

**Recommandation:**
```typescript
import { Request, Response } from 'express';

interface RequestWithRawBody extends Request {
  rawBody?: Buffer;
}

app.use(express.json({
  verify: (req: RequestWithRawBody, res: Response, buf: Buffer) => {
    req.rawBody = buf;
  }
}));
```

---

### ⚠️ MOYEN: Code Commenté/Inutile

**Fichier:** `src/services/webhookWorker.ts:78`

```typescript
if (queueSize === 0) {}
```

**Problème:** Condition vide, code mort.

**Recommandation:** Supprimer ou ajouter un log si nécessaire.

---

### ⚠️ MOYEN: Console.log au Lieu de Logger Structuré

**Problème:** Utilisation de `console.log` partout au lieu d'un logger structuré.

**Impact:**
- Difficile à parser en production
- Pas de niveaux de log (debug, info, warn, error)
- Pas de contexte structuré

**Recommandation:**
```typescript
import pino from 'pino';

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  transport: {
    target: 'pino-pretty',
    options: {
      colorize: true
    }
  }
});

// Utilisation
logger.info({ orderId, email }, 'Webhook received');
logger.error({ error, webhookId }, 'Webhook processing failed');
```

---

### ✅ BON: Configuration TypeScript Stricte

**Fichier:** `tsconfig.json`

**Points positifs:**
- `strict: true`
- `noImplicitAny: true`
- `strictNullChecks: true`

---

## ⚙️ Configuration & Déploiement

### ❌ CRITIQUE: Secrets dans docker-compose.yml

Déjà mentionné dans la section Sécurité.

### ⚠️ ÉLEVÉ: Pas de Variables d'Environnement par Défaut Sécurisées

**Fichier:** `src/config/database.ts:7-11`

**Problème:** Valeurs par défaut hardcodées qui pourraient être utilisées en production par erreur.

**Recommandation:**
```typescript
const requiredEnvVars = ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'];
requiredEnvVars.forEach(varName => {
  if (!process.env[varName]) {
    throw new Error(`Missing required environment variable: ${varName}`);
  }
});
```

---

### ⚠️ MOYEN: Dockerfile Non Optimisé

**Fichier:** `Dockerfile`

**Problème:**
- Pas de multi-stage build
- Copie tous les fichiers avant `npm ci`
- Pas de cache des layers optimisé

**Recommandation:**
```dockerfile
# Stage 1: Build
FROM node:18-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
RUN npm run build

# Stage 2: Production
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY --from=builder /app/dist ./dist
EXPOSE 3000
USER node
CMD ["node", "dist/index.js"]
```

---

### ⚠️ MOYEN: Pas de Health Check dans Dockerfile

**Recommandation:**
```dockerfile
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/health', (r) => {process.exit(r.statusCode === 200 ? 0 : 1)})"
```

---

## 🧪 Tests

### ⚠️ ÉLEVÉ: Pas de Tests Unitaires

**Problème:** Aucun test unitaire pour les fonctions critiques.

**Recommandation:**
- Ajouter Jest ou Vitest
- Tests unitaires pour `addPointsToCustomer`
- Tests unitaires pour `verifyShopifyWebhook`
- Tests unitaires pour les fonctions Redis

---

### ⚠️ MOYEN: Tests d'Intégration Basiques

**Fichier:** `scripts/test.js`

**Points positifs:**
- Tests d'intégration présents
- Couvre les cas principaux

**Améliorations:**
- Utiliser un framework de test (Jest, Mocha)
- Assertions structurées
- Tests isolés (nettoyage de la DB entre tests)
- Tests de charge automatisés

---

### ⚠️ MOYEN: Pas de Tests de Sécurité

**Recommandation:**
- Tests pour vérifier que les webhooks sans HMAC sont rejetés
- Tests pour vérifier que les HMAC invalides sont rejetés
- Tests de rate limiting (quand implémenté)

---

## 📚 Documentation

### ✅ BON: README Complet

**Points positifs:**
- Architecture documentée
- Instructions d'installation
- Exemples d'utilisation

### ⚠️ MOYEN: Pas de Documentation du Code

**Recommandation:**
- JSDoc pour les fonctions publiques
- Documentation des interfaces TypeScript
- Exemples d'utilisation dans les commentaires

---

## 🎯 Recommandations Prioritaires

### 🔴 Priorité CRITIQUE (À corriger immédiatement)

1. **Retirer le secret hardcodé de docker-compose.yml**
   - Utiliser des variables d'environnement
   - Ajouter `.env` au `.gitignore` (déjà fait ✅)

2. **Corriger le bug dans `addPointsToCustomer`**
   - Utiliser le bon `shopify_id` lors de la création de client
   - Ou modifier l'interface `OrderData` pour inclure `customer.shopify_id`

3. **Ajouter validation stricte des entrées**
   - Utiliser Zod ou Joi pour valider les webhooks

### 🟠 Priorité ÉLEVÉE (À corriger cette semaine)

4. **Implémenter le rate limiting**
   - Protéger contre les attaques DoS

5. **Remplacer console.log par un logger structuré**
   - Utiliser Pino ou Winston

6. **Ajouter des tests unitaires**
   - Au minimum pour les fonctions critiques

7. **Améliorer la gestion d'erreurs Redis**
   - Reconnexion automatique
   - Health checks

### 🟡 Priorité MOYENNE (Améliorations)

8. **Optimiser le worker avec BLPOP**
   - Réduire la latence

9. **Ajouter du cache pour les requêtes GET**
   - Améliorer les performances

10. **Optimiser le Dockerfile**
    - Multi-stage build
    - Réduire la taille de l'image

11. **Ajouter monitoring/observabilité**
    - Prometheus metrics
    - Distributed tracing

---

## 📊 Métriques de Qualité

| Catégorie | Score | Commentaire |
|-----------|-------|-------------|
| Sécurité | 5/10 | Secrets hardcodés, pas de rate limiting |
| Architecture | 7/10 | Bien structurée mais bug critique |
| Gestion d'erreurs | 6/10 | Basique, manque de robustesse |
| Performance | 7/10 | Bonne utilisation de transactions, mais polling inefficace |
| Code Quality | 7/10 | TypeScript strict, mais utilisation de `any` |
| Tests | 4/10 | Pas de tests unitaires |
| Documentation | 8/10 | README complet |
| **MOYENNE** | **6.5/10** | |

---

## ✅ Checklist de Correction

- [ ] Retirer secrets hardcodés
- [ ] Corriger bug shopify_id dans addPointsToCustomer
- [ ] Ajouter validation d'entrée (Zod)
- [ ] Implémenter rate limiting
- [ ] Logger structuré (Pino)
- [ ] Tests unitaires (Jest)
- [ ] Gestion erreurs Redis améliorée
- [ ] Optimiser worker (BLPOP)
- [ ] Cache pour GET endpoints
- [ ] Dockerfile optimisé
- [ ] Health checks améliorés
- [ ] Monitoring/observabilité

---

**Fin du rapport d'audit**
