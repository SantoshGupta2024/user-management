# User Management - Angular + Spring Boot in one deployable

A learning project: an Angular 19 single-page app and a Spring Boot 3.4 REST API, built by **one** Maven command into **one** WAR that runs on **one** port.

* Backend: Spring Boot 3.4.1, Spring Web, Spring Data JPA, Spring Security 6 (session cookie + CSRF), Bean Validation, H2 (file)
* Frontend: Angular 19 (standalone components, signals, reactive forms), Bootstrap 5 CSS
* Packaging: executable WAR (`java -jar`, embedded Tomcat) that is also deployable to standalone Tomcat 10.1

**Full guide (architecture, build pipeline, code walkthrough, flows, API, test scenarios):**
[docs/User-Management-Guide.pdf](docs/User-Management-Guide.pdf) (source: [docs/USER-MANAGEMENT-GUIDE.md](docs/USER-MANAGEMENT-GUIDE.md))

**Start here if you are learning from this project:**
* [docs/CODE-WALKTHROUGH.md](docs/CODE-WALKTHROUGH.md): every file and important method explained in the order a request travels, with legacy Java EE equivalents
* [docs/SYSTEM-DESIGN.md](docs/SYSTEM-DESIGN.md): requirements, HLD, LLD (class, ER, API, security), sequence diagrams, trade-offs, production design, diagram tools

## Prerequisites

| Tool | Version | Check |
|------|---------|-------|
| JDK | 17 (e.g. `C:\path\to\jdk-17`) | `java -version` after setting `JAVA_HOME` |
| Node.js / npm | 20.x / 10.x | `node -v`, `npm -v` |
| Angular CLI (only for dev mode) | 19.x | `ng version` |
| Maven | not needed - use the wrapper `mvnw` / `mvnw.cmd` | |

The default `java` on this machine is JDK 8. **Always point `JAVA_HOME` at JDK 17** in the terminal you build/run from.

## Quick start

### PowerShell

```powershell
cd C:\dev\user-management
$env:JAVA_HOME = "C:\path\to\jdk-17"
$env:Path = "$env:JAVA_HOME\bin;$env:Path"

.\mvnw.cmd clean package          # npm install + ng build + Java compile + tests + WAR
java -jar target\user-management.war
```

### Git Bash / Linux / macOS

```bash
cd /c/dev/user-management
export JAVA_HOME=/c/path/to/jdk-17
export PATH="$JAVA_HOME/bin:$PATH"

./mvnw clean package
java -jar target/user-management.war
```

Open **http://localhost:8080** and log in.

| Username | Password | Role |
|----------|----------|------|
| admin | admin123 | ADMIN |
| alice | alice123 | USER |
| bob | bob123 | USER |
| charlie.brown ... xavier.woods (22 sample users) | password1 | USER (every 7th is inactive) |

Stop with `Ctrl+C`. Data is kept in `./data/usermgmt.mv.db` (delete the `data` folder for a fresh seed).

Useful build switches:

| Command | Effect |
|---------|--------|
| `mvnw clean package` | Full build incl. Angular and tests |
| `mvnw -DskipTests package` | Skip tests |
| `mvnw -DskipFrontend package` | Skip `npm install` / `ng build` / copy (Java-only change) |
| `mvnw -DskipFrontend test` | Run only the backend tests (12 tests) |

## Run modes

| Mode | How | URL |
|------|-----|-----|
| **Packaged** (one process) | `java -jar target/user-management.war` | http://localhost:8080 |
| **Dev mode** (two processes, live reload) | Terminal 1: `mvnw -DskipFrontend spring-boot:run`<br>Terminal 2: `cd frontend` then `ng serve` (or `npm start`) | http://localhost:4200 (`/api` proxied to 8080 by `frontend/proxy.conf.json`) |
| **Standalone Tomcat 10.1** | Copy `target/user-management.war` to `<tomcat>/webapps/`, start Tomcat with JDK 17 | http://localhost:8080/user-management/ |
| Simulate a context path | `java -jar target/user-management.war --server.servlet.context-path=/user-management` (Git Bash: prefix `MSYS_NO_PATHCONV=1`) | http://localhost:8080/user-management/ |

Tomcat 9 does **not** work (Spring Boot 3 needs `jakarta.servlet`, i.e. Tomcat 10.1+). See chapter 3 of the guide for details, including where the H2 file goes under Tomcat.

## Handy URLs

* App: http://localhost:8080
* H2 console (dev only): http://localhost:8080/h2-console - JDBC URL `jdbc:h2:file:./data/usermgmt`, user `sa`, empty password
* API: http://localhost:8080/api/... (see the API reference in the guide)

## Project structure

```text
user-management/
|-- pom.xml                       Spring Boot 3.4.1, WAR packaging, npm build via exec-maven-plugin
|-- mvnw, mvnw.cmd, .mvn/         Maven wrapper (Maven 3.9.9)
|-- src/main/java/com/learning/usermanagement/
|   |-- UserManagementApplication.java   main() + SpringBootServletInitializer
|   |-- controller/   AuthController, UserController, ProfileController
|   |-- service/      UserService, ProfileService
|   |-- repository/   UserRepository
|   |-- entity/       User, Role
|   |-- dto/          request/response records, PageResponse, ApiError, ValidationRules
|   |-- mapper/       UserMapper (hand-written)
|   |-- security/     UserDetailsService, SPA CSRF handler, JSON 401/403 handlers
|   |-- exception/    GlobalExceptionHandler + custom exceptions
|   `-- config/       SecurityConfig, SpaWebConfig (static files + SPA fallback), DataSeeder
|-- src/main/resources/application.properties
|-- src/test/...      UserServiceTest (Mockito), UserApiSecurityTest (MockMvc)
|-- frontend/         Angular 19 app (built into target/classes/static)
|   |-- proxy.conf.json
|   `-- src/app/  core/ (models, services, guards, interceptor), shared/, pages/
|-- scripts/smoke-test.sh   curl checks against a running app (bash)
|-- docs/
|   |-- USER-MANAGEMENT-GUIDE.md   the guide (Markdown source)
|   |-- User-Management-Guide.pdf  the guide (generated)
|   `-- build-pdf/                 generator: Markdown -> HTML -> Mermaid SVG -> PDF
`-- data/             H2 database files (created at first run, git-ignored)
```

## Smoke test

With the app running (Git Bash):

```bash
bash scripts/smoke-test.sh            # or: bash scripts/smoke-test.sh http://localhost:8080/user-management
```

It checks the SPA, the deep-link fallback, 401/403, login, CSRF, create/duplicate/validation, self-delete and logout, and prints PASS/FAIL.

## Regenerating the PDF guide

`docs/build-pdf` turns the Markdown into a styled HTML page (cover, table of contents, highlighted code), renders the Mermaid diagrams to SVG in headless Edge/Chrome, and prints it to `docs/User-Management-Guide.pdf`:

```bash
cd docs/build-pdf
npm install        # first time only
node build-pdf.js  # prints diagram count and page count
```

Set `BROWSER_PATH` if Edge/Chrome is not in a standard location.
