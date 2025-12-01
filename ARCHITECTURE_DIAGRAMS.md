# 🏗️ Diagrammes d'Architecture

## Architecture Actuelle vs Recommandée

### 📍 Architecture Actuelle (v1.0.0)

```
┌─────────────────────────────────────────────────────────────┐
│                        MONOLITHIQUE                          │
│                                                              │
│  ┌────────────────────────────────────────────────────────┐ │
│  │               Container: API + Worker                  │ │
│  │                                                        │ │
│  │  ┌──────────────┐         ┌─────────────────┐        │ │
│  │  │   Express    │         │  Worker Loop    │        │ │
│  │  │   REST API   │         │  (while true)   │        │ │
│  │  │              │         │                 │        │ │
│  │  │ - POST /wh   │         │ - dequeue()     │        │ │
│  │  │ - GET /bal   │         │ - process()     │        │ │
│  │  │ - GET /cust  │         │ - markDone()    │        │ │
│  │  └──────────────┘         └─────────────────┘        │ │
│  │         │                          │                  │ │
│  │         └──────────┬───────────────┘                  │ │
│  │                    │                                  │ │
│  └────────────────────┼──────────────────────────────────┘ │
│                       │                                     │
└───────────────────────┼─────────────────────────────────────┘
                        │
            ┌───────────┴────────────┐
            │                        │
            ▼                        ▼
    ┌──────────────┐         ┌─────────────┐
    │  PostgreSQL  │         │    Redis    │
    │              │         │             │
    │ - customers  │         │ - queue     │
    │ - trans.     │         │ - dedup     │
    └──────────────┘         └─────────────┘
```

**⚠️ Problèmes:**
- Worker bloque le process principal
- Scalabilité limitée (1 instance)
- Pas d'isolation des responsabilités
- Performance API affectée par worker

---

### ✅ Architecture Recommandée (v2.0.0)

```
                    ┌─────────────────────────────────┐
                    │      Load Balancer / Nginx      │
                    └────────────┬────────────────────┘
                                 │
                ┌────────────────┴────────────────┐
                │                                  │
                ▼                                  ▼
    ┌─────────────────────┐          ┌─────────────────────┐
    │    API Service      │          │    API Service      │
    │   (Replicas: 2+)    │          │   (Replicas: 2+)    │
    │                     │          │                     │
    │  ┌──────────────┐   │          │  ┌──────────────┐   │
    │  │   Express    │   │          │  │   Express    │   │
    │  │              │   │          │  │              │   │
    │  │ + Helmet     │   │          │  │ + Helmet     │   │
    │  │ + RateLim.   │   │          │  │ + RateLim.   │   │
    │  │ + Validator  │   │          │  │ + Validator  │   │
    │  └──────────────┘   │          │  └──────────────┘   │
    └─────────┬───────────┘          └─────────┬───────────┘
              │                                 │
              └─────────────┬───────────────────┘
                            │
                ┌───────────┴───────────┐
                │                       │
                ▼                       ▼
        ┌──────────────┐        ┌─────────────┐
        │  PostgreSQL  │        │    Redis    │
        │   (Primary)  │        │  (Cluster)  │
        │              │        │             │
        │ + Replica    │        │ - queue     │
        │   (Read)     │        │ - dedup     │
        └──────────────┘        └─────┬───────┘
                                      │
                    ┌─────────────────┴─────────────────┐
                    │                                    │
                    ▼                                    ▼
        ┌─────────────────────┐          ┌─────────────────────┐
        │   Worker Service    │          │   Worker Service    │
        │   (Replicas: 2+)    │          │   (Replicas: 2+)    │
        │                     │          │                     │
        │  ┌──────────────┐   │          │  ┌──────────────┐   │
        │  │ Processor    │   │          │  │ Processor    │   │
        │  │              │   │          │  │              │   │
        │  │ + Retry      │   │          │  │ + Retry      │   │
        │  │ + Backoff    │   │          │  │ + Backoff    │   │
        │  │ + DLQ        │   │          │  │ + DLQ        │   │
        │  └──────────────┘   │          │  └──────────────┘   │
        └─────────────────────┘          └─────────────────────┘
                    │                                    │
                    └──────────────┬─────────────────────┘
                                   │
                                   ▼
                        ┌─────────────────────┐
                        │  Dead Letter Queue  │
                        │     (Redis/SQS)     │
                        └─────────────────────┘
```

**✅ Avantages:**
- Services découplés et scalables
- API performante (pas de worker)
- Workers peuvent scale indépendamment
- Retry et DLQ pour résilience
- Load balancing

---

## Flux de Données

### 1. Réception Webhook (API)

```
Shopify                  API Service              Redis
   │                          │                     │
   │  POST /webhooks          │                     │
   ├─────────────────────────>│                     │
   │  + HMAC header           │                     │
   │                          │                     │
   │                          │  1. Verify HMAC     │
   │                          │  2. Validate input  │
   │                          │  3. Check rate lim. │
   │                          │                     │
   │                          │  4. Check dedup     │
   │                          ├────────────────────>│
   │                          │<────────────────────┤
   │                          │   (exists check)    │
   │                          │                     │
   │                          │  5. Enqueue         │
   │                          ├────────────────────>│
   │                          │   RPUSH queue       │
   │                          │                     │
   │  200 OK (queued)         │                     │
   │<─────────────────────────┤                     │
   │                          │                     │
```

### 2. Traitement Worker

```
Worker                   Redis                PostgreSQL
   │                       │                      │
   │  Poll queue           │                      │
   ├──────────────────────>│                      │
   │  LPOP                 │                      │
   │<──────────────────────┤                      │
   │  webhook data         │                      │
   │                       │                      │
   │                       │  BEGIN SERIALIZABLE  │
   │                       │─────────────────────>│
   │                       │                      │
   │                       │  1. Check duplicate  │
   │                       │  2. Get/Create cust. │
   │                       │  3. Add points       │
   │                       │  4. Insert trans.    │
   │                       │                      │
   │                       │  COMMIT              │
   │                       │<─────────────────────┤
   │                       │                      │
   │  Mark processed       │                      │
   ├──────────────────────>│                      │
   │  SETEX webhook:id     │                      │
   │                       │                      │
```

### 3. Gestion des Erreurs (avec Retry)

```
Worker              Redis Queue           Dead Letter Queue
   │                     │                         │
   │  Process webhook    │                         │
   ├────────X            │                         │
   │  ERROR              │                         │
   │                     │                         │
   │  Retry 1 (1s)       │                         │
   ├────────X            │                         │
   │  ERROR              │                         │
   │                     │                         │
   │  Retry 2 (2s)       │                         │
   ├────────X            │                         │
   │  ERROR              │                         │
   │                     │                         │
   │  Retry 3 (4s)       │                         │
   ├────────X            │                         │
   │  ERROR              │                         │
   │                     │                         │
   │  Move to DLQ        │                         │
   ├─────────────────────┼────────────────────────>│
   │  RPUSH dlq          │                         │
   │                     │                         │
   │  Alert ops team     │                         │
   │                     │                         │
```

---

## Diagramme de Séquence - Race Condition Protection

```
Request A        Request B        Redis         PostgreSQL
    │                │               │                │
    │ POST webhook   │               │                │
    ├───────────────────────────────>│                │
    │                │  POST webhook │                │
    │                ├──────────────>│                │
    │                │               │                │
    │  Check exists  │               │                │
    │<───────────────────────────────┤                │
    │  (not found)   │               │                │
    │                │  Check exists │                │
    │                │<──────────────┤                │
    │                │  (not found)  │                │
    │                │               │                │
    │  Enqueue       │               │                │
    ├───────────────────────────────>│                │
    │                │  Enqueue      │                │
    │                ├──────────────>│                │
    │                │               │                │
    │                                │                │
    Worker A         Worker B        │                │
    │                │               │                │
    │  Dequeue       │               │                │
    ├───────────────────────────────>│                │
    │<───────────────────────────────┤                │
    │  webhook data  │               │                │
    │                │  Dequeue      │                │
    │                ├──────────────>│                │
    │                │<──────────────┤                │
    │                │  webhook data │                │
    │                │               │                │
    │  BEGIN SERIALIZABLE            │                │
    ├───────────────────────────────────────────────>│
    │                │               │                │
    │                │  BEGIN SERIALIZABLE            │
    │                ├───────────────────────────────>│
    │                │               │                │
    │  Check trans_hash              │                │
    │<───────────────────────────────────────────────┤
    │  (not found)   │               │                │
    │                │  Check trans_hash              │
    │                │<───────────────────────────────┤
    │                │  (not found)  │                │
    │                │               │                │
    │  Insert trans  │               │                │
    ├───────────────────────────────────────────────>│
    │                │               │                │
    │  COMMIT ✓      │               │                │
    │<───────────────────────────────────────────────┤
    │                │               │                │
    │                │  Insert trans │                │
    │                ├───────────────────────────────>│
    │                │  ROLLBACK ✗   │                │
    │                │  (duplicate)  │                │
    │                │<───────────────────────────────┤
    │                │               │                │
```

**Protection:** SERIALIZABLE isolation + transaction_hash UNIQUE constraint

---

## Diagramme de Déploiement

### Infrastructure Recommandée (Cloud)

```
┌─────────────────────────────────────────────────────────────────┐
│                          AWS / GCP / Azure                       │
│                                                                  │
│  ┌────────────────────────────────────────────────────────────┐ │
│  │                    Kubernetes Cluster                      │ │
│  │                                                            │ │
│  │  ┌──────────────────────────────────────────────────┐     │ │
│  │  │              Namespace: production               │     │ │
│  │  │                                                  │     │ │
│  │  │  ┌─────────────────────────────────────────┐    │     │ │
│  │  │  │         Ingress Controller              │    │     │ │
│  │  │  │  (nginx / traefik / istio)             │    │     │ │
│  │  │  │                                         │    │     │ │
│  │  │  │  - SSL/TLS termination                 │    │     │ │
│  │  │  │  - Rate limiting                        │    │     │ │
│  │  │  │  - Load balancing                       │    │     │ │
│  │  │  └────────────────┬────────────────────────┘    │     │ │
│  │  │                   │                             │     │ │
│  │  │  ┌────────────────┴────────────────────┐        │     │ │
│  │  │  │      Service: api-service           │        │     │ │
│  │  │  │                                     │        │     │ │
│  │  │  │  ┌─────────┐  ┌─────────┐  ┌──────┴──┐     │     │ │
│  │  │  │  │  API    │  │  API    │  │  API    │     │     │ │
│  │  │  │  │  Pod 1  │  │  Pod 2  │  │  Pod 3  │     │     │ │
│  │  │  │  └─────────┘  └─────────┘  └─────────┘     │     │ │
│  │  │  └─────────────────────────────────────────┘    │     │ │
│  │  │                                                  │     │ │
│  │  │  ┌─────────────────────────────────────────┐    │     │ │
│  │  │  │   Deployment: worker-deployment         │    │     │ │
│  │  │  │                                         │    │     │ │
│  │  │  │  ┌─────────┐  ┌─────────┐  ┌─────────┐│    │     │ │
│  │  │  │  │ Worker  │  │ Worker  │  │ Worker  ││    │     │ │
│  │  │  │  │  Pod 1  │  │  Pod 2  │  │  Pod 3  ││    │     │ │
│  │  │  │  └─────────┘  └─────────┘  └─────────┘│    │     │ │
│  │  │  └─────────────────────────────────────────┘    │     │ │
│  │  │                                                  │     │ │
│  │  │  ┌─────────────────────────────────────────┐    │     │ │
│  │  │  │        ConfigMaps & Secrets             │    │     │ │
│  │  │  │                                         │    │     │ │
│  │  │  │  - Database credentials (encrypted)    │    │     │ │
│  │  │  │  - API keys                            │    │     │ │
│  │  │  │  - Environment config                  │    │     │ │
│  │  │  └─────────────────────────────────────────┘    │     │ │
│  │  │                                                  │     │ │
│  │  └──────────────────────────────────────────────────┘     │ │
│  │                                                            │ │
│  └────────────────────────────────────────────────────────────┘ │
│                                                                  │
│  ┌────────────────────────┐  ┌───────────────────────────────┐ │
│  │   Managed PostgreSQL   │  │      Managed Redis            │ │
│  │   (RDS / Cloud SQL)    │  │   (ElastiCache / MemoryStore) │ │
│  │                        │  │                               │ │
│  │  - Automated backups   │  │  - Cluster mode              │ │
│  │  - Read replicas       │  │  - Automatic failover        │ │
│  │  - Encryption          │  │  - Persistence enabled       │ │
│  └────────────────────────┘  └───────────────────────────────┘ │
│                                                                  │
│  ┌───────────────────────────────────────────────────────────┐ │
│  │                  Monitoring Stack                         │ │
│  │                                                           │ │
│  │  - Prometheus (metrics)                                  │ │
│  │  - Grafana (dashboards)                                  │ │
│  │  - Loki (logs)                                           │ │
│  │  - Jaeger (tracing)                                      │ │
│  │  - Sentry (errors)                                       │ │
│  └───────────────────────────────────────────────────────────┘ │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

---

## Patterns de Scalabilité

### 1. Horizontal Scaling (Recommandé)

```
              Load Balancer
                    │
     ┌──────────────┼──────────────┐
     │              │              │
     ▼              ▼              ▼
   API 1          API 2          API 3
     │              │              │
     └──────────────┴──────────────┘
                    │
              Redis Queue
                    │
     ┌──────────────┼──────────────┐
     │              │              │
     ▼              ▼              ▼
 Worker 1       Worker 2       Worker 3
     │              │              │
     └──────────────┴──────────────┘
                    │
                Database
```

### 2. Message Queue Pattern (Évolution)

```
API Services          Message Broker          Workers
     │                 (RabbitMQ/SQS)            │
     │                       │                   │
     ├──────────────────────>│                   │
     │  Publish message      │                   │
     │                       │                   │
     │                       │  Subscribe        │
     │                       │<──────────────────┤
     │                       │                   │
     │                       │  Deliver msg      │
     │                       ├──────────────────>│
     │                       │                   │
     │                       │  ACK              │
     │                       │<──────────────────┤
```

### 3. Event Sourcing (Futur)

```
Commands          Event Store          Projections
    │                  │                    │
    │  Create Order    │                    │
    ├─────────────────>│                    │
    │                  │                    │
    │                  │  OrderCreated      │
    │                  ├───────────────────>│
    │                  │  PointsAdded       │
    │                  ├───────────────────>│
    │                  │                    │
    │                  │                    │  Update Views
    │                  │                    ├──────────────>
```

---

## Performance Projections

### Throughput Estimé

```
Configuration          Requests/sec    Latency P95
─────────────────────────────────────────────────
Current (1 instance)       100-200         500ms
Recommended (3 API)        500-1000        200ms
Optimized (5 API + LB)     2000-3000       100ms
Kubernetes (10+ pods)      5000-10000      50ms
```

### Bottlenecks Identifiés

1. **SERIALIZABLE transactions** → Utiliser READ COMMITTED quand possible
2. **Single worker instance** → Horizontal scaling
3. **Polling queue** → Event-driven avec notifications
4. **No caching** → Ajouter Redis cache pour lectures

---

## Sécurité en Profondeur (Defense in Depth)

```
┌─────────────────────────────────────────────────┐
│              Layer 1: Network                    │
│  - Firewall                                     │
│  - DDoS protection (CloudFlare / WAF)          │
│  - VPC / Private subnets                       │
└───────────────────┬─────────────────────────────┘
                    │
┌───────────────────┴─────────────────────────────┐
│              Layer 2: Load Balancer              │
│  - SSL/TLS termination                          │
│  - Rate limiting (global)                       │
│  - IP whitelisting                              │
└───────────────────┬─────────────────────────────┘
                    │
┌───────────────────┴─────────────────────────────┐
│              Layer 3: Application                │
│  - Helmet (security headers)                    │
│  - Rate limiting (per endpoint)                 │
│  - Input validation (express-validator)         │
│  - HMAC verification                            │
└───────────────────┬─────────────────────────────┘
                    │
┌───────────────────┴─────────────────────────────┐
│              Layer 4: Data Access                │
│  - Parameterized queries (SQL injection)        │
│  - Connection pooling (max connections)         │
│  - Least privilege (DB user permissions)        │
└───────────────────┬─────────────────────────────┘
                    │
┌───────────────────┴─────────────────────────────┐
│              Layer 5: Data Storage               │
│  - Encryption at rest                           │
│  - Encrypted backups                            │
│  - Access logs                                  │
└─────────────────────────────────────────────────┘
```

---

## CI/CD Pipeline

```
Developer           GitHub              CI/CD               Production
    │                 │                   │                     │
    │  git push       │                   │                     │
    ├────────────────>│                   │                     │
    │                 │                   │                     │
    │                 │  Trigger webhook  │                     │
    │                 ├──────────────────>│                     │
    │                 │                   │                     │
    │                 │                   │  1. Checkout code   │
    │                 │                   │  2. Run tests       │
    │                 │                   │  3. Lint / Format   │
    │                 │                   │  4. Security scan   │
    │                 │                   │  5. Build Docker    │
    │                 │                   │  6. Push registry   │
    │                 │                   │                     │
    │                 │                   │  Deploy to staging  │
    │                 │                   │────────────────────>│
    │                 │                   │                     │
    │                 │                   │  Run E2E tests      │
    │                 │                   │<────────────────────│
    │                 │                   │  Tests pass ✓       │
    │                 │                   │                     │
    │                 │                   │  Deploy to prod     │
    │                 │                   │────────────────────>│
    │                 │                   │                     │
    │                 │  Status: Success  │                     │
    │<────────────────┤<──────────────────┤                     │
    │                 │                   │                     │
```

---

**Prochaine étape:** Consulter `IMPLEMENTATION_GUIDE.md` pour implémenter l'architecture recommandée.
