# Composable Insurance Platform

Kompleksowa platforma ubezpieczeniowa klasy **Composable Insurance Platform** – odpowiedź na wymagania RFP dla ubezpieczyciela/dystrybutora.

---

## Spis treści

1. [Architektura platformy](#architektura-platformy)
2. [Moduły systemu](#moduły-systemu)
3. [Portale użytkowników](#portale-użytkowników)
4. [Szybki start](#szybki-start)
5. [API Reference](#api-reference)
6. [Wymagania RFP – mapowanie](#wymagania-rfp--mapowanie)
7. [Konfiguracja AI](#konfiguracja-ai)
8. [Wdrożenie produkcyjne](#wdrożenie-produkcyjne)

---

## Architektura platformy

```
┌─────────────────────────────────────────────────────────────────┐
│                     WARSTWA PORTALI                              │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────┐ │
│  │  Agent   │ │ Customer │ │ Employer │ │ Employee │ │Admin │ │
│  │  Portal  │ │  Portal  │ │  Portal  │ │  Portal  │ │Panel │ │
│  │ :3001    │ │  :3002   │ │  :3003   │ │  :3004   │ │:3005 │ │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘ └──────┘ │
└──────────────────────────┬──────────────────────────────────────┘
                           │ HTTPS / REST
┌──────────────────────────▼──────────────────────────────────────┐
│                    API GATEWAY  :8000                            │
│         Auth (JWT) · Rate Limiting · Tenant Resolution          │
│              Load Balancing · Request Proxy                      │
└──────┬──────────┬────────┬────────┬───────────┬────────────────┘
       │          │        │        │           │
┌──────▼──┐ ┌────▼───┐ ┌──▼────┐ ┌─▼─────┐ ┌──▼──────────┐
│ Product │ │Tariff  │ │Policy │ │Claims │ │Notification │
│ Factory │ │Engine  │ │Service│ │Service│ │   Service   │
│  :8001  │ │ :8002  │ │ :8003 │ │ :8004 │ │    :8005    │
└────┬────┘ └────┬───┘ └──┬────┘ └──┬────┘ └──────┬──────┘
     │           │        │         │              │
     └───────────┴────────┴─────────┘         ┌───▼──────┐
                           │                  │AI Service│
                     ┌─────▼──────┐           │  :8006   │
                     │ PostgreSQL │           └──────────┘
                     │  (multi-DB)│
                     └─────┬──────┘
                     ┌─────▼──────┐  ┌──────────────┐
                     │   Redis    │  │  RabbitMQ    │
                     │  (cache)   │  │(event broker)│
                     └────────────┘  └──────────────┘
```

### Zasady architektoniczne

| Zasada                  | Implementacja                                              |
|-------------------------|------------------------------------------------------------|
| Mikroserwisy            | 7 niezależnych usług FastAPI                               |
| Wielospółkowość         | `tenant_id` w każdej tabeli, nagłówek `X-Tenant-Id`        |
| Niezależne skalowanie   | Każdy serwis ma własny Dockerfile i może być skalowany     |
| Event-driven            | RabbitMQ – zdarzenia domenowe między serwisami             |
| Caching                 | Redis – taryfikacja i AI (TTL: 5 min / 1 godz.)           |
| Zero-downtime deploy    | Rolling updates w Docker/K8s                               |

---

## Moduły systemu

### 1. Product Factory (:8001)

Centralny rejestr produktów – **jedno źródło prawdy** o produkcie.

**Funkcje:**
- ✅ Definiowanie produktów bez kodowania (API + Admin UI)
- ✅ Atrybuty produktowe (JSONB – dowolna struktura)
- ✅ Wersjonowanie produktów (auto-increment)
- ✅ Klonowanie produktów (nowa wersja = kopia)
- ✅ Zarządzanie OWU jako część definicji produktu
- ✅ Stany: `draft → active → deprecated/withdrawn`
- ✅ Propagacja do wszystkich kanałów przez API
- ✅ Konfiguracja zakresów (covers) z obligatoryjnymi/opcjonalnymi ryzykami

### 2. Tariff Engine (:8002)

Silnik taryfikacyjny z natychmiastową zmianą stawek.

**Funkcje:**
- ✅ Tabele taryfowe (pasma sum ubezpieczenia)
- ✅ Stawka bazowa + modyfikatory (wiek, ryzyko)
- ✅ Algorytmy: `table`, `formula`, `external`
- ✅ Wersjonowanie taryf
- ✅ Aktywacja taryfy w minutach (bez restartu)
- ✅ Cache Redis (5 min) – wydajność kalkulacji
- ✅ Kalkulacja rat (miesięczna / kwartalna / półroczna / roczna)

### 3. Policy Service (:8003)

Zarządzanie wnioskami i polisami przez cały cykl życia.

**Funkcje:**
- ✅ Tworzenie ofert (quotes)
- ✅ Konwersja oferty w polisę (bind)
- ✅ Aneksy do polis (endorsements)
- ✅ Harmonogram płatności
- ✅ Zarządzanie prowizjami agentów
- ✅ Generowanie linków do dokumentów (PDF)
- ✅ Obsługa grup (polisy grupowe)
- ✅ Zdarzenia domenowe → RabbitMQ

### 4. Claims Service (:8004)

Rejestracja i obsługa szkód z uproszczonymi ścieżkami.

**Funkcje:**
- ✅ Rejestracja szkody online (klient z telefonu)
- ✅ Upload dokumentów (zdjęcia, PDF)
- ✅ Śledzenie statusu przez klienta
- ✅ Workflow statusów z walidacją przejść
- ✅ Historia zmian statusu (audit trail)
- ✅ Obsługa zdarzeń masowych
- ✅ Integracja z AI Service (analiza obrazów, fraud detection)

### 5. AI Service (:8006)

Funkcje AI/ML dla automatyzacji procesów.

**Funkcje:**
- ✅ Analiza OWU (wyłączenia, warunki) – Claude/GPT
- ✅ Analiza obrazów szkód (GPT-4 Vision)
- ✅ Detekcja nadużyć (fraud scoring)
- ✅ Chatbot dla klientów (sesje, kontekst)
- ✅ Rekomendacje produktowe (Next Best Product)
- ✅ Ekstrakcja danych z dokumentów (OCR+AI)
- ✅ Tryb demo bez klucza API (mock responses)

### 6. Notification Service (:8005)

Komunikacja wychodząca sterowana zdarzeniami.

**Funkcje:**
- ✅ Email (SMTP / MailHog w dev)
- ✅ Szablony HTML per typ zdarzenia
- ✅ Konsumpcja zdarzeń z RabbitMQ
- ✅ Historia powiadomień
- ✅ Manualne wysyłanie (REST API)

### 7. API Gateway (:8000)

Jednolity punkt wejścia dla wszystkich klientów.

**Funkcje:**
- ✅ JWT Authentication
- ✅ Tenant resolution (X-Tenant-Id)
- ✅ Rate limiting (Redis)
- ✅ Health check wszystkich serwisów
- ✅ Request proxying z zachowaniem nagłówków

---

## Portale użytkowników

| Portal           | Port  | Odbiorcy                | Kluczowe funkcje                                         |
|------------------|-------|-------------------------|----------------------------------------------------------|
| **Agent**        | :3001 | Agenci ubezpieczeniowi  | Dashboard, nowa oferta (wizard), polisy, szkody, klienci |
| **Customer**     | :3002 | Klienci indywidualni    | Moje polisy, zgłoszenie szkody, chatbot AI, samoobsługa  |
| **Employer**     | :3003 | Pracodawcy (HR)         | Grupy, pracownicy, polisy grupowe, raporty HR            |
| **Employee**     | :3004 | Pracownicy              | Moja ochrona, uposażeni, zgłoszenie zdarzenia            |
| **Admin**        | :3005 | Administratorzy         | Product Factory UI, zarządzanie taryfami, status systemu |

### User Story – Samoobsługa klienta (RFP §5.3)

> „Jako klient chcę zalogować się, zobaczyć polisy i szkody,
>  zlecić zmianę w polisie – bez kontaktu z infolinią."

**Implementacja w Customer Portal:**
1. Logowanie → lista polis z możliwością rozwinięcia
2. Szczegóły polisy: suma, okres, składka, dokumenty (PDF)
3. Przycisk „Zgłoś szkodę" → uproszczony formularz 3-krokowy
4. Śledzenie statusu szkody w czasie rzeczywistym
5. Chatbot AI – odpowiedzi na pytania o produkty i polisy

### User Story – Szkoda komunikacyjna z telefonu (RFP §6.2)

> „Klient zgłasza szkodę z telefonu, załączając zdjęcia,
>  a system prowadzi go przez uproszczony proces."

**Implementacja:**
1. Formularz responsywny (mobile-first)
2. Upload zdjęć → `POST /api/v1/claims/{id}/documents`
3. Automatyczna analiza obrazów przez AI Service
4. Status szkody dostępny natychmiast po rejestracji
5. Email z potwierdzeniem (Notification Service)

---

## Szybki start

### Wymagania

- Docker Desktop 24+
- Docker Compose v2
- Git

### Uruchomienie

```bash
# 1. Klonuj repozytorium
git clone <url> insurance-platform
cd insurance-platform

# 2. Skopiuj i uzupełnij zmienne środowiskowe
cp .env.example .env
# Opcjonalnie: dodaj ANTHROPIC_API_KEY lub OPENAI_API_KEY

# 3. Uruchom całą platformę
docker compose up -d

# 4. Poczekaj ~30s na inicjalizację baz danych, następnie:
docker compose logs -f
```

### Dostęp do serwisów

| Serwis               | URL                                              |
|----------------------|--------------------------------------------------|
| Portal Agenta        | http://localhost:3001                            |
| Portal Klienta       | http://localhost:3002                            |
| Portal Pracodawcy    | http://localhost:3003                            |
| Portal Pracownika    | http://localhost:3004                            |
| Panel Admina         | http://localhost:3005                            |
| API Gateway          | http://localhost:8000                            |
| API Docs (Swagger)   | http://localhost:8001/docs (product-factory)     |
| RabbitMQ Management  | http://localhost:15672 (guest/guest)             |
| MailHog (dev email)  | http://localhost:8025                            |
| pgAdmin              | http://localhost:5050 (admin@insurance.local/admin) |

### Szybka weryfikacja

```bash
# Health check wszystkich serwisów
curl http://localhost:8000/health | python -m json.tool

# Utwórz przykładowy produkt
curl -X POST http://localhost:8001/api/v1/products \
  -H "Content-Type: application/json" \
  -H "X-Tenant-Id: 00000000-0000-0000-0000-000000000001" \
  -d '{
    "code": "HEALTH-PLUS",
    "name": "Zdrowie Plus",
    "product_line": "health",
    "description": "Kompleksowe ubezpieczenie zdrowotne",
    "min_sum": 50000,
    "max_sum": 500000,
    "sales_channels": ["agent", "direct", "online"]
  }'

# Utwórz taryfę
curl -X POST http://localhost:8002/api/v1/tariffs \
  -H "Content-Type: application/json" \
  -H "X-Tenant-Id: 00000000-0000-0000-0000-000000000001" \
  -d '{
    "product_code": "HEALTH-PLUS",
    "name": "Taryfa 2024 v1",
    "valid_from": "2024-01-01",
    "base_rate": 2.5,
    "algorithm": "table"
  }'

# Kalkulacja składki (w ciągu minut od zmiany taryfy)
curl -X POST http://localhost:8002/api/v1/tariffs/calculate \
  -H "Content-Type: application/json" \
  -H "X-Tenant-Id: 00000000-0000-0000-0000-000000000001" \
  -d '{
    "product_code": "HEALTH-PLUS",
    "sum_insured": 200000,
    "insured_age": 35,
    "payment_freq": "monthly"
  }'
```

---

## API Reference

Każdy serwis udostępnia Swagger UI pod adresem `/docs`:

| Serwis               | Swagger UI                           |
|----------------------|--------------------------------------|
| Product Factory      | http://localhost:8001/docs           |
| Tariff Engine        | http://localhost:8002/docs           |
| Policy Service       | http://localhost:8003/docs           |
| Claims Service       | http://localhost:8004/docs           |
| Notification Service | http://localhost:8005/docs           |
| AI Service           | http://localhost:8006/docs           |

### Nagłówki autentykacji (multi-tenancy)

```http
Authorization: Bearer <jwt-token>
X-Tenant-Id: <uuid>
X-User-Id: <uuid>
X-User-Role: agent|customer|employer|employee|admin
```

### Kluczowe endpointy

#### Product Factory

```
GET    /api/v1/products                  – lista produktów
POST   /api/v1/products                  – utwórz produkt
GET    /api/v1/products/{id}             – szczegóły produktu (z zakresami i dokumentami)
PUT    /api/v1/products/{id}             – aktualizacja
POST   /api/v1/products/{id}/activate    – aktywuj produkt
POST   /api/v1/products/{id}/withdraw    – wycofaj produkt
POST   /api/v1/products/{id}/clone       – klonuj (nowa wersja)
```

#### Tariff Engine

```
GET    /api/v1/tariffs                   – lista taryf
POST   /api/v1/tariffs                   – nowa taryfa
PUT    /api/v1/tariffs/{id}/activate     – aktywuj taryfę (zmiana stawek w minutach!)
POST   /api/v1/tariffs/calculate         – kalkulacja składki
```

#### Policy Service

```
GET    /api/v1/policies                  – lista polis (filtrowanie: customer, agent, group, status)
POST   /api/v1/policies                  – utwórz ofertę
GET    /api/v1/policies/{id}             – szczegóły polisy
POST   /api/v1/policies/{id}/bind        – konwertuj ofertę w polisę
POST   /api/v1/policies/{id}/cancel      – anuluj polisę
POST   /api/v1/policies/{id}/endorsements – dodaj aneks
GET    /api/v1/policies/{id}/documents   – linki do dokumentów
```

#### Claims Service

```
GET    /api/v1/claims                    – lista szkód
POST   /api/v1/claims                    – rejestruj szkodę
GET    /api/v1/claims/{id}               – szczegóły szkody
PUT    /api/v1/claims/{id}/status        – zmień status (z walidacją przejść)
POST   /api/v1/claims/{id}/documents     – upload dokumentu (zdjęcia, PDF)
GET    /api/v1/claims/{id}/tracking      – śledzenie szkody (widok klienta)
GET    /api/v1/mass-events              – aktywne zdarzenia masowe
```

#### AI Service

```
POST   /api/v1/ai/owu/analyze            – analiza dokumentu OWU
POST   /api/v1/ai/claims/analyze-image   – analiza zdjęcia szkody
POST   /api/v1/ai/recommendations        – rekomendacje produktowe
POST   /api/v1/ai/chat                   – chatbot dla klienta
POST   /api/v1/ai/claims/fraud-detection – detekcja nadużyć
POST   /api/v1/ai/documents/extract      – ekstrakcja danych z dokumentów
```

---

## Wymagania RFP – mapowanie

| Wymaganie RFP                                         | Status | Implementacja                                              |
|-------------------------------------------------------|--------|------------------------------------------------------------|
| Architektura mikroserwisowa                           | ✅     | 7 niezależnych serwisów FastAPI                            |
| Niezależne skalowanie komponentów                     | ✅     | Osobny Dockerfile per serwis, Docker Compose / K8s        |
| Wielospółkowość (multi-tenancy)                       | ✅     | tenant_id w każdej tabeli, nagłówek X-Tenant-Id            |
| Definiowanie produktów bez kodowania                  | ✅     | Product Factory API + Admin Portal UI                      |
| Wersjonowanie produktów                               | ✅     | auto-increment version, klon = nowa wersja                 |
| Kopiowanie i wycofywanie produktów                    | ✅     | POST /clone, POST /withdraw                                |
| OWU jako część definicji produktu                     | ✅     | owu_version, owu_url, product_documents tabela             |
| Silnik taryfikacyjny                                  | ✅     | Tariff Engine z tabelami i algorytmami                     |
| Zmiana stawek w minutach                              | ✅     | PUT /tariffs/{id}/activate – natychmiastowe                |
| Jeden source of truth o produkcie                     | ✅     | Product Factory propaguje do wszystkich serwisów           |
| Portal agenta                                         | ✅     | React App :3001 z pełnym workflow sprzedaży                |
| Portal klienta (samoobsługa)                          | ✅     | React App :3002 – polisy, szkody, chatbot                  |
| Portal pracodawcy (polisy grupowe)                    | ✅     | React App :3003 – HR, grupy, pracownicy                    |
| Portal pracownika                                     | ✅     | React App :3004 – ochrona, uposażeni, zdarzenia            |
| Responsywność (desktop + mobile)                      | ✅     | CSS flexbox/grid, mobile-first forms                       |
| Dynamiczne generowanie dokumentów                     | ✅     | Endpointy /documents (linki do PDF)                        |
| Zarządzanie wnioskami i polisami                      | ✅     | Policy Service – pełny lifecycle                           |
| Billing i komunikacja wychodząca                      | ✅     | Harmonogram płatności + Notification Service               |
| Rejestracja szkód online                              | ✅     | Claims Service + formularz mobilny                         |
| Uproszczone ścieżki (zdarzenia masowe)                | ✅     | Mass Events endpoint + is_mass_event flag                  |
| Śledzenie statusu szkody przez klienta                | ✅     | GET /claims/{id}/tracking                                  |
| AI – analiza OWU                                      | ✅     | POST /ai/owu/analyze (Claude/GPT)                          |
| AI – automatyzacja odpowiedzi klientów                | ✅     | POST /ai/chat (sesje, kontekst)                            |
| AI – analiza obrazów w procesach szkodowych           | ✅     | POST /ai/claims/analyze-image (GPT-4 Vision)               |
| AI – silniki rekomendacyjne                           | ✅     | POST /ai/recommendations (Next Best Product/Action)        |
| Wdrażanie zmian bez przestojów                        | ✅     | Rolling updates, health checks                             |
| Skalowanie poziome                                    | ✅     | Stateless serwisy, Redis cache, load balancing             |
| Etapowe wdrożenie (modułowo)                          | ✅     | Każdy serwis uruchamiany niezależnie                       |
| Dokumentacja systemowa                                | ✅     | README, Swagger UI per serwis                              |

---

## Konfiguracja AI

### Tryb demo (bez klucza API)

Platforma działa bez kluczy AI – serwis AI zwraca odpowiedzi demo z informacją o trybie.

### Z kluczem Anthropic (rekomendowany)

```bash
# .env
ANTHROPIC_API_KEY=sk-ant-...
```

Używa modelu `claude-sonnet-4-6` do:
- analizy OWU
- chatbota klienta
- rekomendacji produktowych
- detekcji nadużyć

### Z kluczem OpenAI

```bash
# .env
OPENAI_API_KEY=sk-...
```

Używa `gpt-4o` dodatkowo do analizy obrazów szkód (Vision).

---

## Wdrożenie produkcyjne

### Docker Compose (środowisko testowe / staging)

```bash
docker compose -f docker-compose.yml up -d --scale policy-service=3
```

### Kubernetes

Pliki K8s znajdują się w katalogu `k8s/` (manifesty Deployment + Service + HPA dla każdego mikroserwisu).

```bash
kubectl apply -f k8s/
```

### Zmienne środowiskowe produkcyjne

```bash
JWT_SECRET=<256-bit-random>
POSTGRES_PASSWORD=<strong-password>
ANTHROPIC_API_KEY=<key>
SMTP_HOST=<smtp-server>
```

### Checklist przed wdrożeniem

- [ ] Zmiana `JWT_SECRET` na losowy 256-bitowy klucz
- [ ] Zmiana haseł PostgreSQL
- [ ] Konfiguracja SMTP dla powiadomień email
- [ ] Dodanie kluczy API (Anthropic / OpenAI)
- [ ] Ustawienie limitów pamięci/CPU w Docker/K8s
- [ ] Konfiguracja HTTPS (certbot/Let's Encrypt)
- [ ] Backup PostgreSQL (cron / managed DB)
- [ ] Monitoring (Prometheus + Grafana lub Datadog)

---

## Struktura projektu

```
Insurance/
├── docker-compose.yml
├── .env.example
├── README.md
├── services/
│   ├── api-gateway/          # Punkt wejścia, auth, routing
│   ├── product-factory/      # Produkty, OWU, zakresy
│   ├── tariff-engine/        # Taryfy, kalkulacja składek
│   ├── policy-service/       # Polisy, aneksy, billing
│   ├── claims-service/       # Szkody, dokumenty, tracking
│   ├── notification-service/ # Email, zdarzenia
│   └── ai-service/           # AI: OWU, obrazy, chat, fraud
├── portals/
│   ├── agent-portal/         # React – portal agenta
│   ├── customer-portal/      # React – samoobsługa klienta
│   ├── employer-portal/      # React – HR pracodawcy
│   ├── employee-portal/      # React – pracownik
│   └── admin-portal/         # React – Product Factory UI
├── shared/
│   └── types/insurance.py    # Wspólne typy domenowe
└── scripts/
    └── init-databases.sh     # Inicjalizacja baz danych
```

---

## Wsparcie i kontakt

Platforma spełnia wymagania RFP dla **Composable Insurance Platform** wspierającej:
- sprzedaż agencyjną i bezpośrednią
- ubezpieczenia grupowe (employer + employee)
- klientów indywidualnych
- procesy posprzedażowe i likwidację szkód

**Time-to-market:** zmiana taryfy < 5 min | nowy produkt < 1 dzień roboczy
