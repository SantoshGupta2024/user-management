# Code Walkthrough: why every file exists

This guide explains the project **file by file, in the order a request travels through it**.
For each file you get: **what it is**, **why it exists**, **how it works** (the important lines), and
**the legacy Java EE equivalent** (Servlet/JSP/EJB/DAO) so you can map it to what you already know.

Read it with the code open side by side. Diagrams are in [SYSTEM-DESIGN.md](SYSTEM-DESIGN.md).

---

## Contents

0. [The big picture in 2 minutes](#0-the-big-picture-in-2-minutes)
1. [Run it locally](#1-run-it-locally)
2. [Build: `pom.xml` (how Angular ends up inside the WAR)](#2-build-pomxml)
3. [Startup: `UserManagementApplication`, `application.properties`, `DataSeeder`](#3-startup)
4. [Data layer: `User`, `Role`, `UserRepository`](#4-data-layer)
5. [DTOs and mapper: why we never return the entity](#5-dtos-and-mapper)
6. [Service layer: `UserService`, `ProfileService`](#6-service-layer)
7. [Controllers: `AuthController`, `UserController`, `ProfileController`](#7-controllers)
8. [Errors: exceptions + `GlobalExceptionHandler` + `ApiError`](#8-errors)
9. [Security: `SecurityConfig` and the 4 security classes](#9-security)
10. [Serving Angular: `SpaWebConfig`](#10-serving-angular-spawebconfig)
11. [Frontend: Angular files one by one](#11-frontend-angular)
12. [Tests](#12-tests)
13. [One request, end to end](#13-one-request-end-to-end)
14. [Legacy-to-modern cheat sheet](#14-legacy-to-modern-cheat-sheet)
15. [Exercises to check your understanding](#15-exercises)

---

## 0. The big picture in 2 minutes

```
Browser (Angular app)
   │  HTTP: /            → index.html + JS/CSS   (static files)
   │  HTTP: /api/...     → JSON                  (REST API)
   ▼
ONE Spring Boot app (embedded Tomcat, port 8080)
   ├─ Security filter chain   (session login, CSRF, 401/403 as JSON)
   ├─ Static files + SPA fallback (serves the built Angular app)
   └─ REST controllers → services → repository → H2 database (file ./data/usermgmt)
```

Three ideas explain almost everything:

1. **One server, one origin.** The Angular build output is copied into the WAR as static files, so the UI and the
   API share `http://localhost:8080`. Same origin means **no CORS** and the browser can use a normal
   **session cookie** (`JSESSIONID`) for login, just like a classic JSP app.
2. **Because we use a cookie, we need CSRF protection.** The browser sends cookies automatically, even on
   requests triggered by other sites. Spring Security puts a CSRF token in a readable cookie (`XSRF-TOKEN`);
   Angular copies it into a header (`X-XSRF-TOKEN`) on every POST/PUT/PATCH/DELETE. An attacker's site can't
   read our cookie, so it can't forge the header.
3. **Layers with one job each:** Controller (HTTP) → Service (business rules + transactions) → Repository (SQL)
   → Entity (table). DTOs carry data in and out so the entity (and the password hash) never leaves the server.

---

## 1. Run it locally

### Prerequisites
| Tool | Version | Check |
|------|---------|-------|
| JDK | 17+ | `java -version` (must show 17, not 1.8) |
| Node.js | 18.19+ / 20+ | `node -v` |
| npm | comes with Node | `npm -v` |
| Maven | **not needed**: the project ships `mvnw` (Maven Wrapper) | |

If your default `java` is JDK 8, point `JAVA_HOME` at a JDK 17 for this terminal only.

### Option A: packaged mode (exactly like production, one server)

PowerShell:
```powershell
cd C:\dev\user-management
$env:JAVA_HOME = "C:\path\to\jdk-17"; $env:Path = "$env:JAVA_HOME\bin;$env:Path"
.\mvnw.cmd clean package          # builds Angular, copies it into the WAR, runs tests
java -jar target\user-management.war
```
Git Bash:
```bash
cd /c/dev/user-management
export JAVA_HOME=/c/path/to/jdk-17; export PATH="$JAVA_HOME/bin:$PATH"
./mvnw clean package
java -jar target/user-management.war
```
Open **http://localhost:8080** and log in:

| User | Password | Role |
|------|----------|------|
| admin | admin123 | ADMIN (sees Users page) |
| alice | alice123 | USER (only profile pages) |
| bob | bob123 | USER |
| charlie.brown, diana.prince, ... | password1 | USER (sample data for paging) |

First build takes a few minutes (npm downloads packages). Later builds are faster.
To skip tests: add `-DskipTests`.

### Option B: dev mode (two servers, instant UI reload while you code)

Terminal 1, backend only (skips the Angular build):
```powershell
.\mvnw.cmd -DskipFrontend spring-boot:run
```
Terminal 2, Angular dev server:
```powershell
cd frontend
npm install        # first time only
npx ng serve       # http://localhost:4200
```
Open **http://localhost:4200**. `ng serve` forwards every `/api/...` call to `localhost:8080` using
`frontend/proxy.conf.json`, so the browser still sees one origin and cookies/CSRF still work.

### Option C: IntelliJ IDEA
1. *File → Open* → select `pom.xml` → *Open as Project*.
2. *File → Project Structure → SDK* → choose a JDK 17.
3. Run `UserManagementApplication` (green arrow next to `main`). That starts the **backend only**.
4. Start the UI with `npx ng serve` in `frontend/` (as in option B) and open http://localhost:4200.

### Look inside the database
Open http://localhost:8080/h2-console
JDBC URL `jdbc:h2:file:./data/usermgmt`, user `sa`, empty password → `SELECT * FROM APP_USERS;`
(Delete the `data/` folder to start again with fresh seed data.)

### Common problems
| Symptom | Fix |
|---------|-----|
| `invalid target release: 17` / `UnsupportedClassVersionError` | `JAVA_HOME` points to JDK 8 |
| `Port 8080 already in use` | stop the other app, or `java -jar target\user-management.war --server.port=8081` |
| Old UI after changing Angular code | run `mvnw clean package` again (packaged mode) or use dev mode |
| `Database may be already in use` | another copy of the app is running; stop it |

---

## 2. Build: `pom.xml`

**What:** Maven build file. **Why:** it turns two projects (Java + Angular) into **one WAR**.

| Part | Why it is there |
|------|-----------------|
| `spring-boot-starter-parent 3.4.1` | Gives tested versions of all Spring libraries, so you don't write `<version>` everywhere |
| `<packaging>war</packaging>` | A WAR can run with `java -jar` (embedded Tomcat) **and** be dropped into a standalone Tomcat |
| `starter-web` | Spring MVC + Jackson (JSON) + embedded Tomcat |
| `starter-data-jpa` | Hibernate + Spring Data repositories |
| `starter-security` | Spring Security (filters, login, CSRF) |
| `starter-validation` | Bean Validation (`@NotBlank`, `@Email`, ...) |
| `h2` (runtime) | Embedded database, nothing to install |
| `starter-tomcat` **provided** | "The server provides Tomcat." Standalone Tomcat already has it; for `java -jar`, Boot keeps it in `WEB-INF/lib-provided` |
| `exec-maven-plugin` (phase `generate-resources`) | Runs `npm install` then `npm run build` in `frontend/` |
| `maven-resources-plugin` (phase `process-resources`) | Copies `frontend/dist/frontend/browser/*` into `target/classes/static/` |
| `spring-boot-maven-plugin` | Repackages the WAR so `java -jar` works |
| profiles `windows` / `unix` | On Windows the npm command is `npm.cmd`; Maven picks the right one automatically |
| property `skipFrontend` | `-DskipFrontend` skips both npm steps (used in dev mode) |

**Key idea:** anything in `classpath:/static/` is served by Spring Boot as a file. By copying the Angular
build there, the Java server becomes the web server for the UI too.

Maven phase order during `package`:
`generate-resources (npm install, ng build)` → `process-resources (copy dist → static)` → `compile` →
`test` → `package (WAR)` → `repackage (executable WAR)`.

---

## 3. Startup

### `UserManagementApplication.java`
```java
@SpringBootApplication
public class UserManagementApplication extends SpringBootServletInitializer { ... main(...) ... configure(...) }
```
- `@SpringBootApplication` = `@Configuration` + `@EnableAutoConfiguration` + `@ComponentScan`.
  It scans `com.learning.usermanagement` and all sub-packages, creating a bean for each `@Component`,
  `@Service`, `@RestController`, `@Configuration`.
- `main()` is used by `java -jar` and by the IDE.
- **Extends `SpringBootServletInitializer` + overrides `configure()`**: only needed when the WAR is deployed to a
  **standalone Tomcat**. Tomcat doesn't call `main()`; it calls this initializer instead (the modern
  replacement for `web.xml`).

*Legacy equivalent:* `web.xml` + a startup servlet/listener that initialises the Spring context.

### `application.properties`
| Property | Meaning / why |
|----------|---------------|
| `server.port=8080` | Embedded Tomcat port |
| `server.servlet.session.timeout=30m` | Session expires after 30 idle minutes (like `<session-timeout>` in web.xml) |
| `session.cookie.http-only=true` | JavaScript can't read `JSESSIONID`, which limits damage from XSS |
| `session.cookie.same-site=lax` | Browser won't send the session cookie on cross-site POSTs (extra CSRF defence) |
| `spring.datasource.url=jdbc:h2:file:./data/usermgmt` | H2 database stored in a file, so data survives restarts |
| `spring.jpa.hibernate.ddl-auto=update` | Hibernate creates/updates the table from the `User` entity. Fine for learning; production uses Flyway/Liquibase scripts |
| `spring.jpa.open-in-view=false` | DB session closes when the service method ends. Prevents hidden lazy-loading SQL from the web layer |
| `spring.h2.console.enabled=true` | Browser SQL console at `/h2-console` (dev only) |
| `spring.data.web.pageable.max-page-size=100` | A client can't ask for 1,000,000 rows with `?size=` |

### `config/DataSeeder.java`
- `implements CommandLineRunner` → Spring calls `run()` **once, after startup**.
- `if (userRepository.count() > 0) return;` → seed only an empty database (so restarts don't duplicate data).
- Creates admin, alice, bob and 22 sample users (every 7th inactive) so you have data for paging and the
  "inactive user can't log in" scenario.
- Passwords go through `passwordEncoder.encode(...)` (BCrypt). Plain text passwords never touch the DB.
- `samplePasswordHash` is computed once and reused: BCrypt is deliberately slow (~100 ms), 22 times would be slow.
- `@Transactional` → all inserts in one transaction (all or nothing).

*Legacy equivalent:* a `CPL_Data.sql`-style seed script, but written in Java so it can hash passwords.

---

## 4. Data layer

### `entity/Role.java`
`enum Role { ADMIN, USER }`. An enum, not a String, so the compiler rejects typos like `"ADMN"`.

### `entity/User.java`
**What:** the JPA entity = one row of table `app_users`.
**Why:** Hibernate maps this class to SQL automatically (like an `.hbm.xml` mapping, but with annotations).

| Annotation | Why |
|------------|-----|
| `@Entity @Table(name="app_users")` | `user` is a reserved word in some databases, so the table is `app_users` |
| `@Id @GeneratedValue(IDENTITY)` | Auto-increment primary key |
| `@Column(nullable=false, unique=true)` on username/email | DB-level guarantee: even if two requests race past the service check, the DB rejects a duplicate |
| `@Column(name="password_hash")` | The column holds a **hash**, never the password. The name makes that obvious |
| `@Enumerated(EnumType.STRING)` | Stores `"ADMIN"`, not `0`. If someone reorders the enum, existing data stays correct |
| `createdAt` `updatable=false` | Creation time can never be changed by an update |
| `@PrePersist onCreate()` | Hibernate calls it **before INSERT** → sets createdAt/updatedAt |
| `@PreUpdate onUpdate()` | Hibernate calls it **before UPDATE** → refreshes updatedAt |
| No setter for createdAt/updatedAt | Only the lifecycle callbacks may set them |

### `repository/UserRepository.java`
```java
public interface UserRepository extends JpaRepository<User, Long> { ... }
```
**There is no implementation class.** Spring Data generates it at startup.
- `JpaRepository` gives you `save`, `saveAndFlush`, `findById`, `findAll(Pageable)`, `delete`, `count` for free.
- **Derived queries:** Spring reads the method *name* and writes the SQL:
  - `findByUsername(String)` → `where username = ?`
  - `existsByUsernameIgnoreCase(String)` → `select count(*) > 0 ... where lower(username) = lower(?)`
  - `existsByEmailIgnoreCaseAndIdNot(email, id)` → "is this email used by **another** user?" (used on update,
    so a user keeping their own email isn't reported as a duplicate)
- `search(term, pageable)` uses `@Query` with **JPQL** (queries on the *class* `User`, not the table) because the
  logic (4 columns, LIKE, case-insensitive) is too long for a method name. `:term` is a bound parameter, so
  no SQL injection.
- Returning `Page<User>` + taking `Pageable` makes Spring add `LIMIT/OFFSET`, `ORDER BY` and run a second
  `count` query for the total.

*Legacy equivalent:* `UserDAO` interface + `UserDAOImpl` with JDBC/HibernateTemplate code, which you no longer write.

---

## 5. DTOs and mapper

### Why DTOs (`dto/` package) instead of returning `User`?
1. **Security:** `User` has the password hash. `UserResponse` doesn't, so it can never leak.
2. **Different shapes per operation:** create needs `username` + `password`; update must **not** change username;
   profile update must **not** change role. One request record per operation makes that impossible to get wrong.
3. **Validation lives on the input DTO,** not on the entity.
4. **API stability:** you can rename a DB column without breaking the JSON contract.

They are Java **records** (immutable, constructor + getters + equals/hashCode generated, e.g. `request.email()`).

| DTO | Used by | Notes |
|-----|---------|-------|
| `LoginRequest` | POST /api/auth/login | `@NotBlank` username/password |
| `CreateUserRequest` | POST /api/users | username pattern, password rules, `@NotNull role`, `active` optional (defaults to true) |
| `UpdateUserRequest` | PUT /api/users/{id} | no username (can't be changed); `newPassword` optional: blank means "keep current password" |
| `StatusUpdateRequest` | PATCH /api/users/{id}/status | just `active` |
| `UpdateProfileRequest` | PUT /api/profile | only email/first/last name: a user can't promote themselves |
| `ChangePasswordRequest` | PUT /api/profile/password | needs `currentPassword` (re-authentication) |
| `UserResponse` | every response with a user | no password field at all |
| `PageResponse<T>` | GET /api/users | our own simple page shape instead of Spring's verbose `Page` JSON |
| `ApiError` | every error | see section 8 |
| `ValidationRules` | constants | username/password regex shared by several DTOs (one place to change) |

Validation annotations only run because controllers use **`@Valid`** on the parameter.

### `mapper/UserMapper.java`
Converts between entity and DTOs **by hand** (no MapStruct) so you can see every line.
- `toResponse(User)`: entity → safe response.
- `toEntity(CreateUserRequest)`: trims text; `active == null` → `true`. **Doesn't set the password**: the
  service hashes it (mapping isn't a security decision).
- `updateEntity(User, UpdateUserRequest)` / `updateEntity(User, UpdateProfileRequest)`: overloaded; each copies
  only the fields that operation is allowed to change.
- `toPageResponse(Page<User>)`: classic `for` loop over the page content + page metadata.

---

## 6. Service layer

Business rules and transactions live here. Controllers stay thin; repositories stay dumb.

### Class-level `@Transactional(readOnly = true)`
Every method runs in a transaction. **Read-only by default** (Hibernate skips dirty-checking, faster).
Methods that write are annotated `@Transactional` again, which overrides it to read-write.
If a `RuntimeException` escapes, the transaction **rolls back**.

*Legacy equivalent:* container-managed JTA transactions on an EJB session bean (`Required`).

### `service/UserService.java` (admin operations)
| Method | Steps and why |
|--------|---------------|
| `getUsers(search, pageable)` | search text present → `repository.search(...)`, else `findAll(pageable)`; map to `PageResponse` |
| `getUser(id)` | `findUser(id)` throws `ResourceNotFoundException` → 404 |
| `createUser(req)` | 1) username taken? → `DuplicateResourceException("username")` → 409. 2) email taken? → 409. 3) map. 4) **hash password**. 5) save |
| `updateUser(id, req, currentUsername)` | load user; `isSelf` = editing yourself? **Self-protection rules:** you can't deactivate yourself or change your own role (otherwise the last admin could lock everyone out). Email unique among *other* users. Map. Optional new password → hash. `saveAndFlush` |
| `updateStatus(id, active, me)` | can't deactivate yourself; set flag; `saveAndFlush` |
| `deleteUser(id, me)` | can't delete yourself; delete |
| `findUser(id)` (private) | one place for "load or 404" |

**Why `saveAndFlush` and not just `save`?** `@PreUpdate` (which sets `updatedAt`) only fires when Hibernate
**flushes** SQL, normally at commit, *after* we have already built the response. Flushing first means the
response contains the new `updatedAt`.

**Why check duplicates in code if the DB has unique constraints?** The code check gives a friendly field
message (`email: already registered`). The DB constraint is the safety net for two simultaneous requests;
that case surfaces as `DataIntegrityViolationException` → 409 in the exception handler.

### `service/ProfileService.java` (the logged-in user's own data)
- `getProfile(username)`: used by `/api/auth/me` and `/api/profile`.
- `updateProfile(username, req)`: same duplicate-email check, only name/email can change.
- `changePassword(username, req)`: `passwordEncoder.matches(current, hash)` → wrong → `InvalidPasswordException` → 400.
  Then `user.setPassword(encode(new))`. **There is no `save()` call** and it still works: the entity is
  *managed* inside the transaction, Hibernate detects the change (**dirty checking**) and issues the UPDATE
  at commit.

The username always comes from the **authenticated session** (`authentication.getName()`), never from the
request body, so a user can't change someone else's profile by editing JSON.

---

## 7. Controllers

Controllers translate HTTP ↔ Java. They contain no business rules.

### `controller/AuthController.java`: `/api/auth`
**`POST /login`** (the most important method in the project):
```java
Authentication authentication = authenticationManager.authenticate(
        UsernamePasswordAuthenticationToken.unauthenticated(username, password));   // 1
if (request.getSession(false) != null) request.changeSessionId();                    // 2
SecurityContext context = securityContextHolderStrategy.createEmptyContext();        // 3
context.setAuthentication(authentication);
securityContextHolderStrategy.setContext(context);
securityContextRepository.saveContext(context, request, response);                  // 4
return profileService.getProfile(authentication.getName());                          // 5
```
1. **Authenticate.** `AuthenticationManager` → `DaoAuthenticationProvider` → `DatabaseUserDetailsService.loadUserByUsername`
   → BCrypt compares the password → checks `disabled`. Failure throws `BadCredentialsException` (→ 401) or
   `DisabledException` (→ 401 "Account is deactivated").
2. **Session fixation protection.** If a session already existed (e.g. created when the CSRF cookie was issued),
   give it a **new id**. An attacker who planted a session id before login can't ride the logged-in session.
3. Put the authenticated user into a fresh `SecurityContext` for *this* request.
4. **Save it into the `HttpSession`.** On every later request Spring Security reads it back from the session
   (that's what "logged in" means). Spring Security 6 doesn't do this automatically for a custom login
   endpoint; you must call `saveContext`.
5. Return the user as JSON (Angular stores it as "current user").

**Why a JSON login endpoint instead of Spring's built-in `formLogin()`?** `formLogin` expects a form post and
answers with redirects (302 to a login page). An Angular app wants **JSON in, JSON/status codes out**.

- **`GET /csrf`**: returns 204 and does nothing else. Calling it makes the security filter send the
  `XSRF-TOKEN` cookie, so Angular has a token before its first POST (needed again after logout, because logout
  clears the token).
- **`GET /me`**: "who am I?". Angular calls it on page load; 200 = logged in, 401 = not logged in.
- **Logout** has no method here: it's configured in `SecurityConfig` (`POST /api/auth/logout` → 204).

### `controller/UserController.java`: `/api/users` (admin only)
- `@PreAuthorize("hasRole('ADMIN')")` on the **class** protects every method. A USER gets 403.
  (Works because `SecurityConfig` has `@EnableMethodSecurity`.)
- `GET /api/users?search=&page=&size=&sort=username,asc`: `@PageableDefault(size=10, sort="username")`
  fills `Pageable` from query params automatically.
- `POST` returns **201 Created** with a `Location: /api/users/{id}` header (REST convention), built with
  `ServletUriComponentsBuilder` so it also works under a context path.
- `PUT /{id}`, `PATCH /{id}/status`, `DELETE /{id}` (204 No Content).
- `Authentication authentication` parameter: Spring injects the logged-in user; we pass the username to the
  service for the self-protection rules.

PUT vs PATCH: PUT replaces the editable fields of the user; PATCH changes one small part (the status).

### `controller/ProfileController.java`: `/api/profile` (any logged-in user)
`GET` own profile, `PUT` update own profile, `PUT /password` change own password (204).

---

## 8. Errors

### Custom exceptions (`exception/`)
| Exception | Thrown when | HTTP |
|-----------|-------------|------|
| `ResourceNotFoundException` | user id/username doesn't exist | 404 |
| `DuplicateResourceException(field, msg)` | username/email taken; carries the **field name** so the UI can show the error under the right input | 409 |
| `BusinessRuleException` | self-delete, self-deactivate, own role change | 409 |
| `InvalidPasswordException` | wrong current password | 400 (attached to field `currentPassword`) |

All extend `RuntimeException`: they roll back the transaction automatically and don't clutter signatures.

### `exception/GlobalExceptionHandler.java`
`@RestControllerAdvice` = one class that catches exceptions thrown by **any controller** and turns them into a
consistent JSON error. Each `@ExceptionHandler` maps one exception type to one status:

| Exception | Status | Why |
|-----------|--------|-----|
| `MethodArgumentNotValidException` (failed `@Valid`) | 400 + `fieldErrors` map | UI shows each message under its field |
| `ResourceNotFoundException` / `NoResourceFoundException` | 404 | |
| `DuplicateResourceException`, `BusinessRuleException`, `DataIntegrityViolationException` | 409 Conflict | request is valid but conflicts with current data |
| `InvalidPasswordException` | 400 | |
| `DisabledException` (more specific, declared first) | 401 "Account is deactivated" | |
| `AuthenticationException` | 401 "Invalid username or password" | same message for unknown user and wrong password, so attackers can't discover usernames |
| `AccessDeniedException` (from `@PreAuthorize`) | 403 | |
| bad JSON / wrong type / unknown sort field | 400 | |
| anything else | 500 + **logged with stack trace** | user sees a generic message; details stay in the log |

### `dto/ApiError.java`
```json
{ "timestamp": "...", "status": 409, "error": "Conflict",
  "message": "Email 'a@b.com' is already registered", "path": "/api/users",
  "fieldErrors": { "email": "Email 'a@b.com' is already registered" } }
```
`@JsonInclude(NON_EMPTY)` drops `fieldErrors` when empty.
*Why not Spring's `ProblemDetail` (RFC 7807)?* Also a good choice; a simple record was picked so you can see
every field. `ProblemDetail` is the standard for public APIs.

*Legacy equivalent:* `<error-page>` in web.xml + `error.jsp`, but returning JSON instead of HTML.

---

## 9. Security

### The filter chain (what happens before any controller runs)
```
request → [CSRF filter] → [load SecurityContext from HttpSession] → [Logout filter]
        → [ExceptionTranslation] → [Authorization: is this URL allowed?] → DispatcherServlet → controller
```
*Legacy equivalent:* the chain of `<filter>`s in web.xml (auth filter, CSRF filter, ...), assembled in Java.

### `config/SecurityConfig.java`, line by line
```java
.authorizeHttpRequests(auth -> auth
    .requestMatchers(antMatcher("/api/auth/login"), antMatcher("/api/auth/csrf")).permitAll()  // anyone
    .requestMatchers(antMatcher("/api/**")).authenticated()                                    // rest of API needs login
    .anyRequest().permitAll())                                                                 // static files + SPA routes are public
```
The UI files must be public (you need the login page before you're logged in). The **data** is protected
because every `/api/**` call needs a session. Admin-only endpoints get a second check via `@PreAuthorize`.
`antMatcher(...)` is used because the H2 console registers a second servlet; plain strings would be ambiguous.

```java
.csrf(csrf -> csrf
    .csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse())   // token stored in cookie XSRF-TOKEN, readable by JS
    .csrfTokenRequestHandler(new SpaCsrfTokenRequestHandler())          // accept the raw token Angular sends in the header
    .ignoringRequestMatchers(antMatcher("/h2-console/**")))             // H2 console has its own forms
```
`withHttpOnlyFalse()` is deliberate: Angular's JavaScript must **read** the cookie to copy it into the
`X-XSRF-TOKEN` header. (Contrast: `JSESSIONID` is HttpOnly because JS never needs it.)

```java
.headers(h -> h.frameOptions(f -> f.sameOrigin()))        // H2 console uses frames; allow same origin only
.securityContext(c -> c.securityContextRepository(repo))  // store login in HttpSession (same bean AuthController uses)
.exceptionHandling(ex -> ex
    .authenticationEntryPoint(jsonEntryPoint)             // not logged in → 401 JSON (instead of redirect to a login page)
    .accessDeniedHandler(jsonAccessDenied))               // forbidden / bad CSRF → 403 JSON
.logout(l -> l.logoutUrl("/api/auth/logout")
              .logoutSuccessHandler(new HttpStatusReturningLogoutSuccessHandler(NO_CONTENT))  // 204, no redirect
              .deleteCookies("JSESSIONID"))
.formLogin(disable).httpBasic(disable)                    // we have our own JSON login; no browser popups
```
Beans:
- `securityContextRepository()`: `HttpSessionSecurityContextRepository` (login lives in the HTTP session).
- `authenticationManager(...)`: `DaoAuthenticationProvider` = "load user from DB + check password with encoder".
- `passwordEncoder()`: `BCryptPasswordEncoder`: salted, slow, one-way hash. The same password gives a
  different hash each time; `matches()` checks it.

### `security/DatabaseUserDetailsService.java`
Spring Security doesn't know our `User` table. This adapter loads our entity and converts it to Spring's
`UserDetails`: username, password hash, `roles(...)` (Spring adds the `ROLE_` prefix, which is why
`hasRole('ADMIN')` matches `ROLE_ADMIN`), and `disabled(!active)`: inactive users can't log in.

### `security/JsonAuthenticationEntryPoint.java` and `JsonAccessDeniedHandler.java`
These handle errors that happen **inside the filter chain**, before any controller, so
`GlobalExceptionHandler` can't see them:
- Entry point: `/api/users` without a session → **401** `ApiError` JSON.
- Access denied handler: missing/invalid CSRF token → **403** "Invalid or missing CSRF token".

Errors thrown **inside controllers** (e.g. `@PreAuthorize` failure, wrong password at login) are handled by
`GlobalExceptionHandler`. Two places, same JSON shape.

### `security/SpaCsrfTokenRequestHandler.java`
The trickiest class. Spring Security 6 by default **masks** (XORs) the CSRF token with random bytes on each
request (protection against the BREACH compression attack). But Angular sends back the **raw** cookie value.
- `resolveCsrfTokenValue(...)`: token came in a **header** (Angular) → compare it **plainly**; came as a form
  parameter → use the masked (XOR) handling.
- `handle(...)`: `csrfToken.get()` forces the (lazy) token to load on every request, so the `XSRF-TOKEN`
  cookie is always present for Angular.

This is the pattern recommended in the Spring Security reference ("Single-Page Applications").

---

## 10. Serving Angular: `SpaWebConfig`

**Problem:** Angular routes like `/users/5/edit` exist only in the browser. If you **refresh** that page, the
browser asks the server for `/users/5/edit`, and there's no such file → 404.

**Solution:** `SpaFallbackResolver`:
1. If the requested file exists in `static/` (e.g. `main-abc123.js`) → serve it.
2. If the path starts with `api/` or `h2-console` → return nothing (let the real 404 / controller handle it).
3. If the last segment has a dot (`missing.js`) → it's a missing file → 404.
4. Otherwise it's an Angular route → serve **`index.html`**; Angular reads the URL and shows the right page.

`BaseHrefTransformer`: `index.html` contains `<base href="/">`. When deployed to a standalone Tomcat as
`user-management.war`, the app lives under `/user-management/`. The transformer rewrites the base href to the
real context path on the fly, so the same build works at `/` and under a context path. This is also why the
Angular services call `'api/users'` (no leading slash): relative to the base href.

---

## 11. Frontend (Angular)

### How Angular starts
`index.html` (`<app-root>`) → `main.ts` `bootstrapApplication(AppComponent, appConfig)` → `app.config.ts`
registers providers → `AppComponent` renders navbar + `<router-outlet>` (where pages appear).

### `app.config.ts`, the frontend "Spring config"
| Provider | Why |
|----------|-----|
| `provideRouter(routes, withComponentInputBinding())` | URL routing. `withComponentInputBinding` puts route params (`:id`) and query params (`returnUrl`) straight into component `input()`s |
| `provideHttpClient(withXsrfConfiguration({cookieName:'XSRF-TOKEN', headerName:'X-XSRF-TOKEN'}), ...)` | Angular automatically copies the CSRF cookie into the header on POST/PUT/PATCH/DELETE. **This line is the client half of CSRF protection** |
| `withInterceptors([authInterceptor])` | Every HTTP response passes through our interceptor (global error handling) |
| `provideAppInitializer(() => ...loadCurrentUser())` | **Before the app shows anything**, call `/api/auth/me`. After a page refresh the app knows if you're still logged in, so guards decide correctly |

### `app.routes.ts`
- `/login`: `guestGuard` (logged-in users are sent away from the login page).
- `''` (parent): `authGuard` protects all children.
  - `''` → redirect to `users` for admins, `profile` for users.
  - `users`, `users/new`, `users/:id/edit`: plus `adminGuard`.
  - `profile`, `profile/password`
- `**` → Not Found page.
- `loadComponent: () => import(...)` = **lazy loading**: each page's code is downloaded only when first visited.

### Guards (`core/guards/`)
Functions that run before navigation; return `true` (allow) or a `UrlTree` (redirect).
- `authGuard`: not logged in → `/login?returnUrl=<where you wanted to go>`.
- `adminGuard`: not admin → toast + `/profile`.
- `guestGuard`: already logged in → `/`.

**Guards are UX, not security.** Anyone can edit JavaScript. Real protection is on the server
(`authenticated()` + `@PreAuthorize`).
*Legacy equivalent:* a JSP that checks the session and redirects, but the real check is the server filter.

### `core/interceptors/auth.interceptor.ts`
One place for HTTP errors (like a global `catch`):
- **401** on a non-auth call → session expired → clear user, toast, go to `/login?returnUrl=...`.
- **403** → toast with the server message (e.g. CSRF or not admin).
- **0** → server unreachable. **≥ 500** → server error toast.
- Always re-throws so the page can still react (e.g. show field errors).

### `core/services/auth.service.ts`
Holds the logged-in user as a **signal** (`signal<User | null>`). Signals are reactive values: when the user
changes, everything that reads `currentUser()`, `isLoggedIn()`, `isAdmin()` (computed signals) updates the UI
automatically (navbar links, guards).
- `loadCurrentUser()`: GET `/api/auth/me`; error → `null` (not logged in), never throws.
- `login()`: **first** GET `/api/auth/csrf` (make sure the XSRF cookie exists), **then** POST login
  (`switchMap` chains the two calls), then store the user.
- `logout()`: POST logout; clear the user whether it succeeds or fails.

### `core/services/user.service.ts` / `profile.service.ts`
Thin wrappers: one method per REST endpoint, returning `Observable`s. `HttpParams` builds the query string
(`page`, `size`, `sort=username,asc`, `search`). Components never build URLs themselves.

### `core/models/user.model.ts`
TypeScript interfaces mirroring the Java DTOs (`User` ≈ `UserResponse`, `ApiError`, `PageResponse`, request types).
Type safety in the frontend: a typo in a field name is a compile error.

### `shared/validation.ts`
- Client-side validators **mirroring** the server rules (same regexes as `ValidationRules.java`): instant
  feedback without a round trip. The server still validates; never trust the client.
- `applyServerErrors(form, error)`: takes `fieldErrors` from the server's `ApiError` (e.g. duplicate email) and
  attaches each message to the matching form control, so server errors appear under the right input.

### Pages (`pages/`)
| Component | What it does |
|-----------|--------------|
| `login` | Reactive form → `auth.login()` → navigate to `returnUrl` or `/`. Shows server message on failure |
| `users/user-list` | State in signals (`query`, `result`, `loading`). Search box is **debounced** (`debounceTime(300)`: wait until typing stops, so you don't send one request per keystroke). Sort toggles asc/desc, pagination window ±2 pages, delete asks a confirm dialog (`async/await`), toggle status, `isSelf()` |
| `users/user-form` | **One component for create and edit.** `id` input present → edit mode: username disabled, password optional, form pre-filled with `patchValue`. Submit → create or update. 400/409 → `applyServerErrors` |
| `profile` | View/edit own name and email |
| `change-password` | Current + new + confirm (`matchFields` validator) |
| `not-found` | Unknown URL |

### Shared UI (`shared/`)
`navbar` (links depend on `isAdmin()`), `toast-container` + `ToastService` (pop-up messages),
`confirm-dialog` + `ConfirmDialogService` (a promise-based "Are you sure?"), `field-errors` (renders the
messages for one form control).

### `proxy.conf.json` (dev mode only)
`ng serve` runs on 4200; this file forwards `/api` and `/h2-console` to 8080. The browser talks only to 4200,
so it's still "same origin": no CORS, cookies work.

---

## 12. Tests

| Test | Type | What it proves |
|------|------|----------------|
| `UserServiceTest` | **Unit test** with Mockito (repository mocked, no Spring, no DB) | Password is hashed and never returned; duplicate username → exception; admin can't delete or deactivate themselves. Fast (milliseconds) |
| `UserApiSecurityTest` | **Integration test** with `@SpringBootTest` + MockMvc (full Spring context and security chain, H2 in memory from `src/test/resources/application.properties`) | 401 JSON without login; 403 for USER on admin API; admin gets a paged list; 403 without CSRF token; 400 with field errors; 201 create then 409 duplicate; login creates a session that works for `/me`; wrong password → 401 |

Run: `mvnw test` (backend). `scripts/smoke-test.sh` runs 17 curl checks against a running server.

---

## 13. One request, end to end

**Admin clicks "Save" on the new-user form:**
1. `UserFormComponent.submit()` → form valid → `userService.createUser(...)`.
2. `HttpClient` POSTs `api/users` with JSON body; Angular adds header `X-XSRF-TOKEN` (from the cookie); the browser
   adds cookie `JSESSIONID` automatically.
3. Embedded Tomcat → Spring Security chain:
   CSRF filter compares header vs cookie ✔ → session filter loads `SecurityContext` (admin) ✔ →
   `/api/**` requires authenticated ✔.
4. `DispatcherServlet` → `UserController.createUser`: `@PreAuthorize ADMIN` ✔, `@Valid` on `CreateUserRequest` ✔.
5. `UserService.createUser` (transaction starts): duplicate checks → `UserMapper.toEntity` → BCrypt hash →
   `repository.save` → `@PrePersist` sets timestamps → INSERT → commit.
6. Controller returns `201` + `Location` + `UserResponse` JSON (no password).
7. Angular: toast "User created" → navigate to `/users` → list reloads.

If the email already exists: step 5 throws `DuplicateResourceException("email")` → `GlobalExceptionHandler` →
409 `{fieldErrors:{email:...}}` → `applyServerErrors` shows the message under the Email input.

---

## 14. Legacy-to-modern cheat sheet

| Classic Java EE (Servlet/JSP/EJB) | This project |
|-----------------------------------|--------------|
| `web.xml` | `@SpringBootApplication` + `SpringBootServletInitializer` + `application.properties` |
| Front controller servlet + action handlers | `DispatcherServlet` + `@RestController` methods |
| JSP pages rendered on the server | Angular components rendered in the browser; server sends JSON |
| EJB session bean / facade | `@Service` class |
| JTA container-managed transaction | `@Transactional` |
| DAO interface + DAOImpl with JDBC/HibernateTemplate | `UserRepository extends JpaRepository` (no impl) |
| `.hbm.xml` mapping | `@Entity` annotations |
| Value object / bean | DTO record |
| Hand-written auth/CSRF servlet filters | Spring Security filter chain configured in `SecurityConfig` |
| `<error-page>` + `error.jsp` | `@RestControllerAdvice` returning JSON |
| JNDI datasource from the app server | `spring.datasource.*` properties |
| SQL seed script | `CommandLineRunner` seeder |
| Ant build producing a WAR | Maven (`mvnw`) producing an executable WAR |
| JavaScript validation + server validation | Angular validators + Bean Validation (both) |

---

## 15. Exercises

Do these in order; each one touches every layer.
1. **Add a `phone` field.** Entity column → DTOs (+ `@Pattern`) → mapper → Angular model → form + validator → list column.
2. **Add `GET /api/users/stats`** returning counts of active/inactive/admins. (Repository `countByActive`, service, controller, small card on the list page.)
3. **Lock an account after 5 failed logins.** Where would you count failures? Which exception gives 401 "locked"?
4. **Write a test** proving a USER gets 403 on `DELETE /api/users/1`.
5. **Replace `ddl-auto=update` with Flyway** (`V1__create_app_users.sql`). Why is this safer in production?
6. **Explain aloud** (interview practice): why the CSRF cookie is not HttpOnly but `JSESSIONID` is.
