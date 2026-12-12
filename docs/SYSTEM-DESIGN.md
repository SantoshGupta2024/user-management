# User Management: System Design (HLD, LLD, Sequence Diagrams)

Companion to [CODE-WALKTHROUGH.md](CODE-WALKTHROUGH.md) (which explains each file).
Diagrams are written in **Mermaid**, so they render on GitHub and in VS Code's Markdown preview (with the
"Markdown Preview Mermaid Support" extension). See [section 7](#7-tools-to-draw-these-diagrams) for drawing tools.

## Contents
1. [Requirements](#1-requirements)
2. [High-Level Design (HLD)](#2-high-level-design-hld)
3. [Low-Level Design (LLD)](#3-low-level-design-lld)
4. [Sequence diagrams](#4-sequence-diagrams)
5. [Design decisions and trade-offs](#5-design-decisions-and-trade-offs)
6. [Taking it to production (scaled design)](#6-taking-it-to-production)
7. [Tools to draw these diagrams](#7-tools-to-draw-these-diagrams)
8. [How to present this design in an interview](#8-how-to-present-this-design-in-an-interview)

---

## 1. Requirements

### Functional
| # | Requirement | Who |
|---|-------------|-----|
| F1 | Log in / log out with username + password | everyone |
| F2 | List users with search, sort and pagination | ADMIN |
| F3 | Create, edit, delete users; activate/deactivate | ADMIN |
| F4 | An admin can't delete/deactivate themselves or change their own role | system rule |
| F5 | View and edit own profile (name, email) | any logged-in user |
| F6 | Change own password (must know the current one) | any logged-in user |
| F7 | Inactive users can't log in | system rule |
| F8 | Username and email are unique (case-insensitive) | system rule |

### Non-functional
| Quality | Target in this project |
|---------|------------------------|
| Security | BCrypt passwords, HttpOnly session cookie, CSRF protection, role-based access, session fixation protection, no password in any response |
| Usability | Field-level validation messages (client + server), deep links survive refresh |
| Deployability | One artifact (WAR) runs with `java -jar` or in standalone Tomcat 10.1 |
| Maintainability | Layered architecture, DTOs, single global error format, tests |
| Scale (as built) | Single instance, embedded H2; fine for tens of concurrent users. Section 6 shows how to scale |

---

## 2. High-Level Design (HLD)

### 2.1 System context
```mermaid
flowchart LR
    Admin["Admin user"] -->|manages users| UM
    User["Normal user"] -->|manages own profile| UM
    UM["User Management System"] -->|reads / writes| DB[("H2 database file")]
```

### 2.2 Container / deployment view: packaged mode (the default)
```mermaid
flowchart LR
    subgraph Browser
        SPA["Angular SPA<br/>(JS/CSS/HTML)"]
    end
    subgraph JVM["One JVM: java -jar user-management.war (port 8080)"]
        Tomcat["Embedded Tomcat"]
        Sec["Spring Security filter chain"]
        Static["Static resources + SPA fallback<br/>(Angular build in classpath:/static)"]
        API["REST API<br/>Controllers → Services → Repository"]
        Tomcat --> Sec
        Sec --> Static
        Sec --> API
    end
    DB[("H2 file<br/>./data/usermgmt")]
    SPA -->|"GET / , /users/5/edit → index.html, *.js"| Tomcat
    SPA -->|"/api/** JSON + JSESSIONID cookie + X-XSRF-TOKEN header"| Tomcat
    API -->|JDBC via Hibernate| DB
```
**Key point:** UI and API come from the **same origin** (`localhost:8080`), so there's no CORS and a session
cookie works naturally.

### 2.3 Dev mode (two servers)
```mermaid
flowchart LR
    B["Browser<br/>http://localhost:4200"] --> NG["ng serve (4200)<br/>live reload"]
    NG -->|"proxy /api, /h2-console<br/>(proxy.conf.json)"| BOOT["Spring Boot (8080)<br/>API only"]
    BOOT --> DB[("H2 file")]
```

### 2.4 Standalone Tomcat deployment
```mermaid
flowchart LR
    B[Browser] -->|"http://host:8080/user-management/"| T["Apache Tomcat 10.1"]
    T --> W["webapps/user-management.war<br/>(SpringBootServletInitializer)"]
    W --> DB[(H2 / real DB)]
```
`BaseHrefTransformer` rewrites `<base href>` to `/user-management/` so the same Angular build works.

### 2.5 Logical layers
```mermaid
flowchart TB
    subgraph Frontend["Frontend (Angular)"]
        Pages["Pages (components)"] --> Services["Services (HTTP)"]
        Guards["Route guards"] -.-> Pages
        Interceptor["HTTP interceptor"] -.-> Services
    end
    subgraph Backend["Backend (Spring Boot)"]
        Filters["Security filters"] --> Controllers
        Controllers --> SvcLayer["Services (rules, @Transactional)"]
        SvcLayer --> Repo["Repository (Spring Data JPA)"]
        Controllers -. errors .-> Advice["GlobalExceptionHandler"]
        SvcLayer --> Mapper["UserMapper (Entity ↔ DTO)"]
    end
    Services -->|JSON over HTTP| Filters
    Repo --> H2[(H2)]
```

### 2.6 Technology choices (HLD level)
| Concern | Choice | Why |
|---------|--------|-----|
| UI | Angular 19 (standalone components, signals) | Rich SPA, strong typing |
| API | Spring Boot 3.4 (Spring MVC, REST/JSON) | Standard, productive, Java 17 |
| Auth | Server session + cookie | Same origin → simplest secure option; easy logout/revoke |
| CSRF | Spring Security cookie-to-header token | Required whenever auth is a cookie |
| Persistence | Spring Data JPA + Hibernate | No DAO boilerplate |
| DB | H2 file | Zero install for learning; swap to PostgreSQL by config |
| Packaging | Executable WAR | Runs alone or in Tomcat |

---

## 3. Low-Level Design (LLD)

### 3.1 Package structure
```
com.learning.usermanagement
├── UserManagementApplication      entry point (+ WAR initializer)
├── config       SecurityConfig, SpaWebConfig, DataSeeder
├── controller   AuthController, UserController, ProfileController
├── service      UserService, ProfileService
├── repository   UserRepository
├── entity       User, Role
├── dto          request/response records, ApiError, PageResponse, ValidationRules
├── mapper       UserMapper
├── exception    custom exceptions + GlobalExceptionHandler
└── security     DatabaseUserDetailsService, JsonAuthenticationEntryPoint,
                 JsonAccessDeniedHandler, SpaCsrfTokenRequestHandler
```

### 3.2 Class diagram: backend core
```mermaid
classDiagram
    direction LR
    class UserController {
        +getUsers(search, pageable) PageResponse
        +getUser(id) UserResponse
        +createUser(CreateUserRequest) ResponseEntity
        +updateUser(id, UpdateUserRequest, auth) UserResponse
        +updateStatus(id, StatusUpdateRequest, auth) UserResponse
        +deleteUser(id, auth) ResponseEntity
    }
    class ProfileController {
        +getProfile(auth) UserResponse
        +updateProfile(UpdateProfileRequest, auth) UserResponse
        +changePassword(ChangePasswordRequest, auth) ResponseEntity
    }
    class AuthController {
        +login(LoginRequest, req, res) UserResponse
        +csrf() ResponseEntity
        +me(auth) UserResponse
    }
    class UserService {
        +getUsers(search, pageable) PageResponse
        +getUser(id) UserResponse
        +createUser(CreateUserRequest) UserResponse
        +updateUser(id, UpdateUserRequest, currentUsername) UserResponse
        +updateStatus(id, active, currentUsername) UserResponse
        +deleteUser(id, currentUsername) void
        -findUser(id) User
    }
    class ProfileService {
        +getProfile(username) UserResponse
        +updateProfile(username, UpdateProfileRequest) UserResponse
        +changePassword(username, ChangePasswordRequest) void
    }
    class UserRepository {
        <<interface>>
        +findByUsername(username) Optional~User~
        +existsByUsernameIgnoreCase(username) boolean
        +existsByEmailIgnoreCase(email) boolean
        +existsByEmailIgnoreCaseAndIdNot(email, id) boolean
        +search(term, pageable) Page~User~
    }
    class UserMapper {
        +toResponse(User) UserResponse
        +toEntity(CreateUserRequest) User
        +updateEntity(User, UpdateUserRequest) void
        +updateEntity(User, UpdateProfileRequest) void
        +toPageResponse(Page~User~) PageResponse
    }
    class User {
        -Long id
        -String username
        -String email
        -String firstName
        -String lastName
        -String password
        -Role role
        -boolean active
        -Instant createdAt
        -Instant updatedAt
        ~onCreate()
        ~onUpdate()
    }
    class Role {
        <<enumeration>>
        ADMIN
        USER
    }
    UserController --> UserService
    ProfileController --> ProfileService
    AuthController --> ProfileService
    UserService --> UserRepository
    UserService --> UserMapper
    ProfileService --> UserRepository
    ProfileService --> UserMapper
    UserRepository ..> User
    User --> Role
```

### 3.3 Class diagram: security
```mermaid
classDiagram
    direction LR
    class SecurityConfig {
        +securityFilterChain(http) SecurityFilterChain
        +securityContextRepository() SecurityContextRepository
        +authenticationManager(uds, encoder) AuthenticationManager
        +passwordEncoder() PasswordEncoder
    }
    class DatabaseUserDetailsService {
        +loadUserByUsername(username) UserDetails
    }
    class JsonAuthenticationEntryPoint {
        +commence(req, res, ex) "401 JSON"
    }
    class JsonAccessDeniedHandler {
        +handle(req, res, ex) "403 JSON"
    }
    class SpaCsrfTokenRequestHandler {
        +handle(req, res, token)
        +resolveCsrfTokenValue(req, token) String
    }
    class UserDetailsService { <<interface>> }
    class AuthenticationEntryPoint { <<interface>> }
    class AccessDeniedHandler { <<interface>> }
    class CsrfTokenRequestHandler { <<interface>> }
    DatabaseUserDetailsService ..|> UserDetailsService
    JsonAuthenticationEntryPoint ..|> AuthenticationEntryPoint
    JsonAccessDeniedHandler ..|> AccessDeniedHandler
    SpaCsrfTokenRequestHandler ..|> CsrfTokenRequestHandler
    SecurityConfig --> JsonAuthenticationEntryPoint
    SecurityConfig --> JsonAccessDeniedHandler
    SecurityConfig --> SpaCsrfTokenRequestHandler
    SecurityConfig --> DatabaseUserDetailsService
    DatabaseUserDetailsService --> UserRepository
```

### 3.4 Data model (ER)
```mermaid
erDiagram
    APP_USERS {
        BIGINT id PK "identity"
        VARCHAR username UK "50, not null"
        VARCHAR email UK "100, not null"
        VARCHAR first_name "50, not null"
        VARCHAR last_name "50, not null"
        VARCHAR password_hash "100, BCrypt"
        VARCHAR role "ADMIN or USER"
        BOOLEAN active "default true"
        TIMESTAMP created_at "set once"
        TIMESTAMP updated_at "set on every update"
    }
```
One table is enough for this scope. If roles became many-to-many (a user with several roles), you'd add `ROLES` and
`USER_ROLES` tables.

### 3.5 API contract
| Method | Path | Role | Request | Success | Errors |
|--------|------|------|---------|---------|--------|
| GET | /api/auth/csrf | public | - | 204 + `XSRF-TOKEN` cookie | |
| POST | /api/auth/login | public | `{username, password}` | 200 `UserResponse` + session | 400, 401, 403 (no CSRF) |
| GET | /api/auth/me | logged in | - | 200 `UserResponse` | 401 |
| POST | /api/auth/logout | logged in | - | 204 | 403 (no CSRF) |
| GET | /api/users?search&page&size&sort | ADMIN | query params | 200 `PageResponse<UserResponse>` | 400 (bad sort), 401, 403 |
| GET | /api/users/{id} | ADMIN | - | 200 | 404 |
| POST | /api/users | ADMIN | `CreateUserRequest` | 201 + `Location` | 400, 409 |
| PUT | /api/users/{id} | ADMIN | `UpdateUserRequest` | 200 | 400, 404, 409 |
| PATCH | /api/users/{id}/status | ADMIN | `{active}` | 200 | 404, 409 (self) |
| DELETE | /api/users/{id} | ADMIN | - | 204 | 404, 409 (self) |
| GET | /api/profile | logged in | - | 200 | 401 |
| PUT | /api/profile | logged in | `UpdateProfileRequest` | 200 | 400, 409 |
| PUT | /api/profile/password | logged in | `{currentPassword, newPassword}` | 204 | 400 |

All errors use one shape: `{timestamp, status, error, message, path, fieldErrors?}`.

### 3.6 Security design
```mermaid
flowchart TB
    R["HTTP request"] --> CSRF{"Unsafe method?<br/>POST/PUT/PATCH/DELETE"}
    CSRF -->|yes| CHK{"X-XSRF-TOKEN header<br/>== XSRF-TOKEN cookie?"}
    CHK -->|no| E403["403 JSON<br/>(JsonAccessDeniedHandler)"]
    CHK -->|yes| CTX
    CSRF -->|no: GET| CTX["Load SecurityContext<br/>from HttpSession (JSESSIONID)"]
    CTX --> AUTHZ{"URL rule"}
    AUTHZ -->|"/api/auth/login, /api/auth/csrf"| OK["Controller"]
    AUTHZ -->|"/api/** and not logged in"| E401["401 JSON<br/>(JsonAuthenticationEntryPoint)"]
    AUTHZ -->|"/api/** and logged in"| PRE{"@PreAuthorize<br/>hasRole ADMIN?"}
    AUTHZ -->|"anything else (UI files)"| STATIC["Static file / index.html"]
    PRE -->|"no (UserController)"| E403b["403 JSON<br/>(GlobalExceptionHandler)"]
    PRE -->|"yes or not required"| OK
```
| Threat | Defence |
|--------|---------|
| Password theft from DB | BCrypt hash (salted, slow) |
| Session hijack via XSS | `JSESSIONID` is HttpOnly |
| Session fixation | `request.changeSessionId()` on login |
| CSRF | Cookie-to-header token + SameSite=Lax |
| Privilege escalation | Role checked on the server (`@PreAuthorize`); profile DTO has no role field |
| User enumeration | Same 401 message for unknown user and wrong password |
| Mass assignment | Separate request DTOs per operation |
| Data leak | `UserResponse` never contains the password |

### 3.7 Error handling design
```mermaid
flowchart LR
    F["Exception in security filter"] -->|"not logged in"| EP["JsonAuthenticationEntryPoint → 401"]
    F -->|"CSRF fail"| AD["JsonAccessDeniedHandler → 403"]
    C["Exception in controller/service"] --> GEH["GlobalExceptionHandler"]
    GEH --> V["Validation → 400 + fieldErrors"]
    GEH --> N["NotFound → 404"]
    GEH --> D["Duplicate / BusinessRule / DataIntegrity → 409"]
    GEH --> A["Authentication → 401, AccessDenied → 403"]
    GEH --> X["Anything else → 500 (logged)"]
```

### 3.8 Frontend LLD
```mermaid
flowchart TB
    App["AppComponent<br/>(navbar, router-outlet, toasts, confirm dialog)"]
    App --> Login["LoginComponent<br/>/login (guestGuard)"]
    App --> Shell["'' (authGuard)"]
    Shell --> List["UserListComponent<br/>/users (adminGuard)"]
    Shell --> Form["UserFormComponent<br/>/users/new, /users/:id/edit"]
    Shell --> Profile["ProfileComponent<br/>/profile"]
    Shell --> Pwd["ChangePasswordComponent<br/>/profile/password"]
    App --> NF["NotFoundComponent **"]
    List --> US["UserService"]
    Form --> US
    Profile --> PS["ProfileService"]
    Pwd --> PS
    Login --> AS["AuthService<br/>(currentUser signal)"]
    US --> HTTP["HttpClient + XSRF + authInterceptor"]
    PS --> HTTP
    AS --> HTTP
```
State: `AuthService.user` signal (global); each page keeps its own state in signals (`query`, `result`, `loading`).

---

## 4. Sequence diagrams

### 4.1 App start / page refresh (who am I?)
```mermaid
sequenceDiagram
    actor U as User
    participant B as Browser (Angular)
    participant S as Spring Boot
    U->>B: open http://localhost:8080/users
    B->>S: GET /users
    S-->>B: index.html (SPA fallback)
    B->>S: GET main.js, styles.css
    S-->>B: static files
    Note over B: APP_INITIALIZER runs before routing
    B->>S: GET /api/auth/me (cookie JSESSIONID if any)
    alt session valid
        S-->>B: 200 UserResponse
        Note over B: currentUser = admin, authGuard + adminGuard pass
        B-->>U: Users page
    else no session
        S-->>B: 401 JSON
        Note over B: currentUser = null, authGuard redirects
        B-->>U: /login?returnUrl=/users
    end
```

### 4.2 Login
```mermaid
sequenceDiagram
    actor U as User
    participant A as Angular (AuthService)
    participant F as Security filters
    participant C as AuthController
    participant M as AuthenticationManager
    participant D as DatabaseUserDetailsService
    participant R as UserRepository
    participant H as HttpSession
    U->>A: submit username + password
    A->>F: GET /api/auth/csrf
    F-->>A: 204 + Set-Cookie XSRF-TOKEN
    A->>F: POST /api/auth/login + header X-XSRF-TOKEN
    F->>F: CSRF header == cookie ✔
    F->>C: login(LoginRequest)
    C->>M: authenticate(username, password)
    M->>D: loadUserByUsername(username)
    D->>R: findByUsername
    R-->>D: User entity
    D-->>M: UserDetails (hash, ROLE_ADMIN, enabled)
    M->>M: BCrypt.matches(password, hash)
    alt wrong password or unknown user
        M-->>C: BadCredentialsException
        C-->>A: 401 "Invalid username or password"
    else user inactive
        M-->>C: DisabledException
        C-->>A: 401 "Account is deactivated"
    else success
        M-->>C: Authentication
        C->>H: changeSessionId() (fixation protection)
        C->>H: saveContext(SecurityContext)
        C-->>A: 200 UserResponse + Set-Cookie JSESSIONID (HttpOnly)
        A-->>U: navigate to returnUrl or home
    end
```

### 4.3 List users (search + sort + page)
```mermaid
sequenceDiagram
    actor Ad as Admin
    participant L as UserListComponent
    participant S as Spring Boot
    participant UC as UserController
    participant US as UserService
    participant R as UserRepository
    participant DB as H2
    Ad->>L: type "ali" (debounced 300 ms)
    L->>S: GET /api/users?search=ali&page=0&size=10&sort=username,asc
    S->>S: session → admin, @PreAuthorize ADMIN ✔
    S->>UC: getUsers("ali", Pageable)
    UC->>US: getUsers
    US->>R: search("ali", pageable)
    R->>DB: SELECT ... WHERE lower(username) LIKE ... ORDER BY username LIMIT 10
    R->>DB: SELECT count(*) ...
    DB-->>R: rows + total
    R-->>US: Page<User>
    US-->>UC: PageResponse<UserResponse> (via UserMapper)
    UC-->>L: 200 JSON
    L-->>Ad: table + pagination
```

### 4.4 Create user (validation, duplicate, success)
```mermaid
sequenceDiagram
    actor Ad as Admin
    participant FC as UserFormComponent
    participant SEC as Security filters
    participant UC as UserController
    participant US as UserService
    participant R as UserRepository
    participant G as GlobalExceptionHandler
    Ad->>FC: fill form, click Save
    FC->>FC: client validators ✔
    FC->>SEC: POST /api/users {json} + X-XSRF-TOKEN + JSESSIONID
    SEC->>SEC: CSRF ✔, authenticated ✔
    SEC->>UC: createUser(@Valid CreateUserRequest)
    alt bean validation fails
        UC-->>G: MethodArgumentNotValidException
        G-->>FC: 400 {fieldErrors}
        FC-->>Ad: messages under fields
    else valid
        UC->>US: createUser(request)
        US->>R: existsByUsernameIgnoreCase / existsByEmailIgnoreCase
        alt duplicate
            US-->>G: DuplicateResourceException(field)
            G-->>FC: 409 {fieldErrors: {email: ...}}
            FC-->>Ad: message under Email
        else new
            US->>US: map + BCrypt.encode(password)
            US->>R: save(user)  [@PrePersist sets timestamps]
            R-->>US: saved User (id)
            US-->>UC: UserResponse
            UC-->>FC: 201 Created + Location /api/users/{id}
            FC-->>Ad: toast + go to /users
        end
    end
```

### 4.5 Update user with self-protection rule
```mermaid
sequenceDiagram
    actor Ad as Admin (admin)
    participant UC as UserController
    participant US as UserService
    participant R as UserRepository
    Ad->>UC: PUT /api/users/1 {role: USER, active: true, ...}
    UC->>US: updateUser(1, request, "admin")
    US->>R: findById(1)
    R-->>US: User admin
    US->>US: isSelf = true and role changes
    US-->>UC: BusinessRuleException "You cannot change your own role"
    UC-->>Ad: 409 Conflict JSON
```

### 4.6 Change password
```mermaid
sequenceDiagram
    actor U as User
    participant PC as ProfileController
    participant PS as ProfileService
    participant R as UserRepository
    participant E as PasswordEncoder
    U->>PC: PUT /api/profile/password {currentPassword, newPassword}
    PC->>PS: changePassword(username from session, request)
    PS->>R: findByUsername
    R-->>PS: User (managed entity)
    PS->>E: matches(current, hash)
    alt mismatch
        PS-->>U: 400 {fieldErrors: {currentPassword: incorrect}}
    else match
        PS->>E: encode(newPassword)
        PS->>PS: user.setPassword(newHash)
        Note over PS,R: no save() call: dirty checking issues UPDATE at commit
        PS-->>U: 204 No Content
    end
```

### 4.7 Session expired during use
```mermaid
sequenceDiagram
    actor U as User
    participant B as Angular
    participant I as authInterceptor
    participant S as Spring Boot
    Note over S: 30 min idle → session invalidated
    U->>B: click "Next page"
    B->>S: GET /api/users?page=1
    S-->>B: 401 JSON (JsonAuthenticationEntryPoint)
    B->>I: error passes through interceptor
    I->>I: clear currentUser, toast "session expired"
    I-->>U: navigate to /login?returnUrl=/users
```

### 4.8 Logout
```mermaid
sequenceDiagram
    actor U as User
    participant A as AuthService
    participant S as Spring Security LogoutFilter
    U->>A: click Logout
    A->>S: POST /api/auth/logout + X-XSRF-TOKEN
    S->>S: invalidate HttpSession, clear CSRF token, delete JSESSIONID cookie
    S-->>A: 204
    A->>A: currentUser = null
    A-->>U: /login
```

### 4.9 Build pipeline (`mvnw package`)
```mermaid
sequenceDiagram
    participant Dev as Developer
    participant MVN as Maven
    participant NPM as npm / Angular CLI
    participant FS as target/
    Dev->>MVN: mvnw clean package
    MVN->>NPM: npm install (generate-resources)
    MVN->>NPM: npm run build → frontend/dist/frontend/browser
    MVN->>FS: copy dist → target/classes/static (process-resources)
    MVN->>MVN: compile Java, run tests
    MVN->>FS: user-management.war (Spring Boot repackage)
    Dev->>FS: java -jar target/user-management.war
```

---

## 5. Design decisions and trade-offs

| Decision | Alternatives | Why this one | Cost |
|----------|--------------|--------------|------|
| Session cookie auth | JWT in header | Same origin; server can revoke instantly (logout, deactivate) | Server state; needs sticky sessions or a shared session store to scale (section 6) |
| CSRF cookie-to-header | Synchronizer token in hidden fields | Angular supports it built-in | JS must read the cookie (`HttpOnly=false` for XSRF-TOKEN only) |
| One WAR for UI + API | Separate UI hosting (nginx/S3) + API | One artifact, no CORS, simple deploy | UI and API release together |
| Custom JSON login endpoint | `formLogin()` | SPA wants JSON + status codes, not redirects | Must save SecurityContext manually |
| DTO records + hand mapper | Expose entity / MapStruct | Safety + clarity for learning | Some boilerplate |
| `ddl-auto=update` | Flyway migrations | Zero setup for learning | **Not for production**: use Flyway |
| H2 file DB | PostgreSQL | Nothing to install | Single process, not for production |
| Offset pagination | Keyset (cursor) pagination | Simple, supports page numbers | Slow on very deep pages of huge tables |
| LIKE '%term%' search | Full-text index / Elasticsearch | Simple | Full table scan on large data |

---

## 6. Taking it to production

What changes when you need several instances, real users and uptime.

```mermaid
flowchart LR
    U[Users] --> DNS["DNS + HTTPS (TLS cert)"]
    DNS --> LB["Load balancer<br/>(nginx / AWS ALB)"]
    LB --> A1["App instance 1<br/>(WAR / container)"]
    LB --> A2["App instance 2"]
    A1 --> RS[("Redis<br/>Spring Session")]
    A2 --> RS
    A1 --> PG[("PostgreSQL<br/>primary")]
    A2 --> PG
    PG --> PGR[("Read replica<br/>(optional)")]
    A1 --> LOG["Logs / metrics<br/>(ELK, Prometheus/Grafana)"]
    A2 --> LOG
```
| Change | Why |
|--------|-----|
| **Spring Session + Redis** (or sticky sessions on the LB) | The HTTP session must be visible to every instance; otherwise a user's next request may hit an instance that doesn't know them |
| **PostgreSQL + Flyway** | Real database; versioned, reviewable schema migrations instead of `ddl-auto` |
| **HTTPS + `Secure` cookies** | Cookies only over TLS; required for `SameSite=None` if ever needed |
| **Disable H2 console** | Dev-only tool |
| **Rate limit + account lockout on login** | Stop password guessing |
| **Audit log table** | Who changed which user, when (compliance) |
| **Actuator health checks** | LB removes unhealthy instances |
| **Externalised config/secrets** | Env vars / secrets manager, never in the repo |
| **Indexes** on `lower(username)`, `lower(email)` | Fast duplicate checks and search |
| **CI/CD** | Build + test + deploy automatically |

Capacity rough check: user admin screens are low traffic. One instance with 512 MB heap and PostgreSQL handles
hundreds of concurrent admin users; the second instance is mainly for **availability**, not load.

---

## 7. Tools to draw these diagrams

| Tool | Best for | Cost | Notes |
|------|----------|------|-------|
| **draw.io / diagrams.net** | Clean HLD, deployment, AWS diagrams | Free | Web (app.diagrams.net), desktop app, and **VS Code extension "Draw.io Integration"** (edit `.drawio` files inside VS Code). Has AWS/Azure/UML shape libraries. **Recommended for HLD/LLD documents** |
| **Excalidraw** | Quick hand-drawn sketches, interview whiteboarding | Free | excalidraw.com, no sign-up; VS Code extension "Excalidraw". **Best for practising system-design interviews** |
| **Mermaid** (used in this doc) | Diagrams as code inside Markdown | Free | Renders on GitHub; edit live at mermaid.live; VS Code extension "Markdown Preview Mermaid Support". Version-controlled with your code |
| **PlantUML** | Detailed UML (sequence, class, component) as code | Free | VS Code extension "PlantUML" (needs Java). More precise UML than Mermaid |
| **Lucidchart** | Polished diagrams, team collaboration | Free tier, then paid | Common in companies |
| **Microsoft Visio** | Corporate documentation | Paid | If your company already has it |
| **IntelliJ IDEA (Ultimate)** | Auto-generated class/UML diagrams from code | Paid edition | Right-click package → Diagrams → Show Diagram |

**Suggested workflow:**
1. Sketch the idea in **Excalidraw** (2 minutes, no perfection).
2. Draw the final HLD / deployment diagram in **draw.io** and save the `.drawio` file in `docs/` (PNG export for the README).
3. Keep sequence and class diagrams as **Mermaid** in Markdown so they stay next to the code and get reviewed in pull requests.

---

## 8. How to present this design in an interview

A 2-minute structure you can reuse for any system:
1. **Requirements** (30 s): who uses it, what they do (F1–F8), key non-functionals (security).
2. **HLD** (45 s): draw 2.2: browser, one Spring Boot app serving UI + API, DB. Say *why* one origin (cookie session, no CORS).
3. **Deep dive** (45 s): pick login (4.2) or create user (4.4); walk through filters → controller → service → repo; mention CSRF, BCrypt, session fixation.
4. **Trade-offs + scaling** (as asked): section 5 and section 6: session store in Redis, PostgreSQL + Flyway, load balancer, HTTPS.

Typical follow-up questions:
- *Why sessions and not JWT?* Same origin, instant revocation, simpler; JWT fits cross-domain/mobile/microservices.
- *Why do you need CSRF if you have a session?* The browser sends the cookie automatically, even on a request another site triggers; the token proves the request came from our page.
- *What happens with two app instances?* Sessions must be shared (Spring Session/Redis) or sticky.
- *How do you stop an admin locking everyone out?* Self-protection rules in `UserService` (can't delete/deactivate self or change own role).
- *Why DTOs?* Never leak the password hash; prevent mass assignment; stable API contract.
