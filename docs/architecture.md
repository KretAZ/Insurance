# Architektura techniczna – Composable Insurance Platform

## Wzorce architektoniczne

### 1. Mikroserwisy (Microservices)

Każdy serwis odpowiada za jedną domenę biznesową:

```
Domain                  Service              Database
─────────────────────── ──────────────────── ──────────────────
Zarządzanie produktami  product-factory      product_factory DB
Taryfikacja             tariff-engine        tariff_engine DB
Polisy                  policy-service       policy_service DB
Szkody                  claims-service       claims_service DB
Powiadomienia           notification-service notification_service DB
AI/ML                   ai-service           Redis (cache)
```

### 2. Multi-tenancy

Separacja danych tenant-ów na poziomie wierszy (Row-Level Security):

```sql
-- Każde zapytanie filtruje po tenant_id
SELECT * FROM products WHERE tenant_id = $1 AND ...

-- Nagłówek HTTP przekazuje kontekst tenant-a
X-Tenant-Id: 00000000-0000-0000-0000-000000000001
```

### 3. Event-Driven Architecture

```
Policy Service ──publish──> RabbitMQ Exchange "policy_events"
                               ├──> Notification Service (consumer)
                               ├──> AI Service (fraud check)
                               └──> Audit Service (future)

Claims Service ──publish──> RabbitMQ Exchange "claim_events"
                               ├──> Notification Service (email)
                               └──> AI Service (image analysis trigger)
```

### 4. CQRS Light

- **Commands**: POST/PUT/DELETE → serwisy piszą do PostgreSQL
- **Queries**: GET → mogą być cachowane w Redis
- Kalkulacja składek: wynik cachowany 5 min w Redis

## Przepływ danych – Nowa polisa

```
1. Agent Portal          POST /api/v1/tariffs/calculate
2. Tariff Engine         ← odczyt aktywnej taryfy, Redis cache
3. Agent Portal          POST /api/v1/policies (status: quote)
4. Policy Service        → INSERT into policies
5. Agent Portal          POST /api/v1/policies/{id}/bind
6. Policy Service        → UPDATE status = 'active'
                         → PUBLISH policy.bound → RabbitMQ
7. Notification Service  → consume policy.bound
                         → send email to customer
```

## Przepływ danych – Zgłoszenie szkody (mobile)

```
1. Customer Portal (mobile)  POST /api/v1/claims
2. Claims Service            → INSERT into claims (status: registered)
                             → PUBLISH claim.registered → RabbitMQ
3. Notification Service      → consume → send confirmation email
4. Customer Portal           POST /api/v1/claims/{id}/documents (photo)
5. Claims Service            → save to storage, INSERT claim_documents
                             → PUBLISH claim.document_uploaded
6. AI Service                → consume → analyze image
                             → update ai_triage_score on claim
7. Customer Portal           GET /api/v1/claims/{id}/tracking
                             ← status + status_label in Polish
```

## Bezpieczeństwo

### Autentykacja JWT

```python
payload = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
# payload zawiera: sub (user_id), tenant_id, role, exp
```

### Autoryzacja (RBAC)

| Rola            | Product | Tariff | Policy | Claims | AI |
|-----------------|---------|--------|--------|--------|----|
| super_admin     | CRUD    | CRUD   | CRUD   | CRUD   | R  |
| tenant_admin    | CRUD    | CRUD   | CRUD   | CRUD   | R  |
| underwriter     | R       | CRUD   | CRUD   | RU     | R  |
| agent           | R       | R      | CRU    | R      | R  |
| customer        | R       | -      | R(own) | CR(own)| R  |
| employer_hr     | R       | -      | R(grp) | R(grp) | -  |
| employee        | R       | -      | R(own) | C(own) | -  |
| claims_handler  | R       | -      | R      | CRUD   | R  |

### Rate Limiting

```python
# Per IP, 60 req/min by default
RATE_LIMIT = int(os.getenv("RATE_LIMIT_PER_MINUTE", "60"))
```

## Skalowalność

### Horizontal Pod Autoscaler (K8s)

```yaml
minReplicas: 2
maxReplicas: 10
targetCPUUtilizationPercentage: 70
```

### Database Connection Pooling

```python
pool = await asyncpg.create_pool(DSN, min_size=2, max_size=10)
```

### Redis Cache Strategy

| Klucz              | TTL    | Zawartość                    |
|--------------------|--------|------------------------------|
| `tariff:{tenant}:{product}` | 5 min | Aktywna taryfa      |
| `calc:{tenant}:{params}`    | 5 min | Wynik kalkulacji    |
| `owu_analysis:{hash}`       | 1 godz | Analiza OWU        |
| `chat:{session_id}`         | 30 min | Historia czatu      |

## Wdrożenie bez przestojów (Zero-Downtime)

1. Nowe kontenery uruchamiane przed wyłączeniem starych
2. Health check przed przekierowaniem ruchu
3. Database migrations: additive-only (nowe kolumny, tabele)
4. Feature flags dla ryzykownych zmian
5. Rollback: `docker compose up -d --scale service=0` → restart poprzedniej wersji
