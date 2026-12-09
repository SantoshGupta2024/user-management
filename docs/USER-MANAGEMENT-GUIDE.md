# 1. What We Are Building

This project is a small but complete **User Management** application. It is deliberately "real-world shaped": a single-page Angular frontend, a Spring Boot REST backend, a database, session-based security with CSRF protection, validation on both sides, paging, and tests. Everything is packaged into **one WAR file** that runs on **one server and one port**.

The goal is not feature count. The goal is that you, coming from Servlets/JSP/EJB/WebSphere, can read every file, understand why it is there, and map it to something you already know.

## 1.1 Feature list

| Area | Features |
|------|----------|
| Authentication | Login with username/password (JSON), session cookie (`JSESSIONID`), `GET /api/auth/me`, logout, session-fixation protection, deactivated users cannot log in |
| Authorization | Two roles: `ADMIN`, `USER`. URL rule (`/api/**` needs login) + method security (`@PreAuthorize("hasRole('ADMIN')")`) |
| User administration (ADMIN) | Paged, sortable, searchable user list; create, edit, activate/deactivate, delete (with confirm dialog). An admin cannot delete, deactivate or change the role of their own account |
| Self service (any user) | View and edit own profile (email, first/last name), change password (current password verified) |
| Validation | Bean Validation on the server (`@NotBlank`, `@Email`, `@Size`, `@Pattern`), the same rules in Angular reactive forms, server field errors shown under the matching input |
| Errors | One JSON error shape for everything: 400, 401, 403, 404, 409, 500 |
| CSRF | Cookie-to-header pattern: server sets `XSRF-TOKEN` cookie, Angular sends `X-XSRF-TOKEN` header automatically |
| Persistence | H2 file database in `./data/usermgmt` (survives restarts), H2 web console at `/h2-console` |
| Seed data | `admin/admin123` (ADMIN), `alice/alice123`, `bob/bob123` (USER) and 22 sample users (password `password1`, every 7th inactive) |
| Packaging | One executable WAR: `java -jar user-management.war`, also deployable to standalone Tomcat 10.1 |
| Dev mode | Spring Boot on 8080 + `ng serve` on 4200 with a proxy for `/api` |

## 1.2 UI walkthrough (no screenshots needed)

1. **Open `http://localhost:8080`.** Angular boots, calls `GET /api/auth/me`, gets `401` (not logged in) and the route guard sends you to **/login**. The login card lists the demo accounts.
2. **Log in as `admin` / `admin123`.** You land on **/users**: a table with Username, Name, Email, Role badge, Status badge (green *Active* / red *Inactive*), Created date and the buttons *Edit*, *Deactivate/Activate*, *Delete*. Your own row shows a blue **you** badge.
3. **Search** by typing in the search box (300 ms debounce; matches username, email, first or last name). **Sort** by clicking a column header (click again to reverse; an arrow shows the direction). **Page** with *Previous / 1 2 3 / Next* and change *Rows per page*.
4. **+ New user** opens the form. Leave fields empty or type an invalid email and press *Create user*: red messages appear under each field (client-side validation). Use an existing username such as `alice`: the server answers `409` and the message "Username 'alice' is already taken" appears under the username field (server-side error mapped to the field).
5. **Edit** a user: the username is read-only; a blank "New password" keeps the old password.
6. **Delete** a user: a modal confirm dialog appears. Confirm and a green toast appears bottom-right.
7. Click **Delete** or **Deactivate** on **your own row**: the server refuses with `409` and a red toast explains why. (The buttons are intentionally not hidden: it demonstrates that the server, not the UI, is the real guard.)
8. **My Profile** shows your details and lets you edit email and names. **Change Password** asks for the current password plus the new one twice.
9. **Logout**, then log in as **`alice` / `alice123`**. The navbar no longer has a *Users* link and the role badge says `USER`. Typing `/users` in the address bar redirects you to your profile with a warning toast (the `adminGuard`). Even if you bypass the UI, the API returns `403`.
10. Type a nonsense URL like `/abc`: the Angular **404 page** is shown.

# 2. Architecture

## 2.1 One server, two kinds of content

The packaged application is one Spring Boot process with an **embedded Tomcat**. That single Tomcat serves two completely different things:

* **Static files** - `index.html`, `main-XXXX.js`, `styles-XXXX.css`, `favicon.ico` - the compiled Angular app. They live in the WAR under `WEB-INF/classes/static/` (on the classpath as `/static`).
* **JSON REST API** under `/api/**`, implemented with `@RestController` classes.

```mermaid
flowchart TB
    B["Browser<br/>Angular SPA"] -->|"HTTP :8080"| T["Embedded Tomcat<br/>(Servlet container)"]
    T --> F["Servlet Filter chain<br/>incl. Spring Security<br/>FilterChainProxy"]
    F --> D["DispatcherServlet"]
    D -->|"/api/** matched by<br/>@RequestMapping"| C["@RestController<br/>AuthController, UserController,<br/>ProfileController"]
    D -->|"everything else"| R["ResourceHttpRequestHandler<br/>classpath:/static/ + SPA fallback"]
    C --> S["@Service<br/>business rules, @Transactional"]
    S --> P["JpaRepository<br/>Spring Data JPA / Hibernate"]
    P --> H[("H2 file DB<br/>./data/usermgmt")]
    R --> X["index.html, *.js, *.css"]
```

The order inside the `DispatcherServlet` matters: Spring MVC asks its handler mappings in order. `RequestMappingHandlerMapping` (your `@GetMapping`/`@PostMapping` methods) comes **before** the resource handler mapping. So `/api/users` always hits the controller, and anything that no controller claims falls through to the static resource handler.

## 2.2 Why one origin matters

The browser's **origin** is scheme + host + port. When Angular is served from `http://localhost:8080` and calls `http://localhost:8080/api/users`, both are the **same origin**. Consequences:

* **No CORS configuration** is needed. CORS only exists for cross-origin calls.
* **Cookies just work.** The session cookie `JSESSIONID` is sent automatically with every API call. No tokens in `localStorage`, no `Authorization` header code.
* **CSRF protection is needed** - precisely because cookies are sent automatically, a malicious page on another site could make your browser send a forged `POST` with your cookie. The CSRF token (which the attacker's page cannot read) closes that hole. See chapter 5.
* In **dev mode** (`ng serve` on 4200) the browser would see two origins. The Angular dev server **proxy** fixes that: the browser only talks to 4200, and the dev server forwards `/api` to 8080 behind the scenes. So dev mode is same-origin too.

## 2.3 Layers and package structure

```text
com.learning.usermanagement
 |-- UserManagementApplication   main() + SpringBootServletInitializer (WAR support)
 |-- controller   AuthController, UserController, ProfileController  (HTTP <-> DTO)
 |-- service      UserService, ProfileService      (business rules, transactions)
 |-- repository   UserRepository                   (Spring Data JPA interface)
 |-- entity       User, Role                       (JPA-mapped table app_users)
 |-- dto          *Request, UserResponse, PageResponse, ApiError, ValidationRules
 |-- mapper       UserMapper                       (hand-written entity <-> DTO)
 |-- security     DatabaseUserDetailsService, SpaCsrfTokenRequestHandler,
 |                JsonAuthenticationEntryPoint, JsonAccessDeniedHandler
 |-- exception    GlobalExceptionHandler + custom exceptions
 `-- config       SecurityConfig, SpaWebConfig, DataSeeder
```

| This project | Legacy Servlet/JSP/EJB equivalent |
|--------------|-----------------------------------|
| Embedded Tomcat inside the app | WebSphere/JBoss server you deploy *into* |
| `@RestController` method | `Servlet.doGet/doPost` or a Front-Controller `Handler` class wired via `.properties` |
| Jackson converting JSON <-> DTO | Manually reading `request.getParameter(...)`, writing JSP or JSON by hand |
| `@Service` + `@Transactional` | Stateless Session Bean with container-managed JTA transactions |
| `JpaRepository` interface | DAO interface + `DAOImpl` with JDBC/`HibernateDaoSupport` |
| DTO + `UserMapper` | DTO/VO + "assembler" classes |
| Spring Security `FilterChainProxy` | Your own `AuthorizationFilter`, `CSRFFilter` in `web.xml` |
| `application.properties` | `web.xml` context params, JNDI resources, `config.properties` |
| `@RestControllerAdvice` | `<error-page>` in `web.xml` + try/catch in every servlet |
| Spring IoC constructor injection | `ResourceLocator`/JNDI lookups, `new`, Spring XML beans |

# 3. Build Pipeline and Run Modes

## 3.1 One Maven build produces everything

The Angular app lives in `frontend/` but is **not** a separate deployable. Maven drives the whole build:

```mermaid
flowchart TB
    A["mvnw clean package"] --> B["generate-resources phase"]
    B --> C["exec-maven-plugin: npm install<br/>(frontend/node_modules)"]
    C --> D["exec-maven-plugin: npm run build<br/>= ng build, production config"]
    D --> E["frontend/dist/frontend/browser/<br/>index.html, main-HASH.js, styles-HASH.css"]
    E --> F["process-resources phase<br/>maven-resources-plugin copy-resources"]
    F --> G["target/classes/static/"]
    H["src/main/java"] --> I["compile phase"]
    I --> J["test phase: JUnit 5 + MockMvc"]
    G --> K["package phase: maven-war-plugin"]
    J --> K
    K --> L["spring-boot-maven-plugin repackage"]
    L --> M["target/user-management.war<br/>executable + deployable"]
```

The relevant part of `pom.xml`:

```xml
<plugin>
    <groupId>org.codehaus.mojo</groupId>
    <artifactId>exec-maven-plugin</artifactId>
    <version>3.5.0</version>
    <configuration>
        <executable>${npm.executable}</executable>
        <workingDirectory>${frontend.dir}</workingDirectory>
        <skip>${skipFrontend}</skip>
    </configuration>
    <executions>
        <execution>
            <id>npm-install</id>
            <phase>generate-resources</phase>
            <goals><goal>exec</goal></goals>
            <configuration>
                <arguments>
                    <argument>install</argument>
                    <argument>--no-audit</argument>
                    <argument>--no-fund</argument>
                </arguments>
            </configuration>
        </execution>
        <execution>
            <id>npm-build</id>
            <phase>generate-resources</phase>
            <goals><goal>exec</goal></goals>
            <configuration>
                <arguments>
                    <argument>run</argument>
                    <argument>build</argument>
                </arguments>
            </configuration>
        </execution>
    </executions>
</plugin>

<plugin>
    <groupId>org.apache.maven.plugins</groupId>
    <artifactId>maven-resources-plugin</artifactId>
    <executions>
        <execution>
            <id>copy-angular-dist</id>
            <phase>process-resources</phase>
            <goals><goal>copy-resources</goal></goals>
            <configuration>
                <skip>${skipFrontend}</skip>
                <outputDirectory>${project.build.outputDirectory}/static</outputDirectory>
                <resources>
                    <resource>
                        <directory>${frontend.dist}</directory>
                        <filtering>false</filtering>
                    </resource>
                </resources>
            </configuration>
        </execution>
    </executions>
</plugin>
```

**Windows vs Linux/macOS.** On Windows, `npm` is a batch file, `npm.cmd`. A Java process (Maven) cannot start a `.cmd` by the bare name `npm`. Two OS-activated profiles set the right executable name:

```xml
<profile>
    <id>windows</id>
    <activation><os><family>windows</family></os></activation>
    <properties><npm.executable>npm.cmd</npm.executable></properties>
</profile>
<profile>
    <id>unix</id>
    <activation><os><family>unix</family></os></activation>
    <properties><npm.executable>npm</npm.executable></properties>
</profile>
```

**Why exec-maven-plugin and not frontend-maven-plugin?** `frontend-maven-plugin` downloads its own copy of Node and npm into the project. That is great for CI servers without Node, but it needs internet access to the Node distribution site during the build and adds another version to keep in sync. Here Node 20 and npm are already installed, so calling the installed `npm` is simpler, faster, and one less moving part. The trade-off: the build machine must have Node/npm on the `PATH`. Switching later is easy (see Exercises).

**Why `npm install` and not `npm ci`?** `npm ci` deletes `node_modules` and reinstalls everything on every build (slow). `npm install` is a no-op when nothing changed and still respects `package-lock.json`. For a CI pipeline, `npm ci` is the better choice.

**Skipping the frontend.** `-DskipFrontend` skips both the npm steps and the copy. Use it when you only changed Java code, or when running the backend for dev mode:

```text
mvnw -DskipFrontend spring-boot:run
```

## 3.2 What is inside the WAR

```text
user-management.war
 |-- META-INF/MANIFEST.MF        Main-Class: org.springframework.boot.loader.launch.WarLauncher
 |                               Start-Class: com.learning.usermanagement.UserManagementApplication
 |-- org/springframework/boot/loader/...   the launcher used by "java -jar"
 `-- WEB-INF/
     |-- classes/
     |   |-- application.properties
     |   |-- com/learning/usermanagement/...    your compiled classes
     |   `-- static/                            the Angular build output
     |       |-- index.html
     |       |-- main-XXXXXXXX.js, chunk-*.js, polyfills-*.js
     |       `-- styles-XXXXXXXX.css, favicon.ico
     |-- lib/            runtime jars (Spring, Hibernate, H2, Jackson, ...)
     `-- lib-provided/   tomcat-embed-*.jar  (only used by "java -jar", ignored by a real Tomcat)
```

The trick that makes the WAR "dual use" is `spring-boot-starter-tomcat` with **scope `provided`**:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-tomcat</artifactId>
    <scope>provided</scope>
</dependency>
```

The Spring Boot repackager puts "provided" jars into `WEB-INF/lib-provided`. `java -jar` (the `WarLauncher`) adds them to the classpath and starts an embedded Tomcat. A standalone Tomcat only looks at `WEB-INF/lib`, so it never sees a second Tomcat inside your app.

## 3.3 The three ways to run

| Mode | Command | URL | Who serves Angular? | When to use |
|------|---------|-----|---------------------|-------------|
| Packaged, embedded Tomcat | `java -jar target/user-management.war` | http://localhost:8080 | Spring Boot (from `static/`) | Production-like, what you ship |
| Standalone Tomcat 10.1 | copy WAR to `webapps/` | http://localhost:8080/user-management | Spring Boot inside Tomcat | Ops teams with existing Tomcat servers |
| Dev mode | backend: `mvnw -DskipFrontend spring-boot:run`<br>frontend: `cd frontend` then `ng serve` | http://localhost:4200 | Angular dev server (live reload) | Daily development |

```mermaid
flowchart LR
    subgraph DEV["Dev mode - two processes"]
        B1["Browser"] -->|"http://localhost:4200"| NG["ng serve :4200<br/>live reload"]
        NG -->|"proxy /api and /h2-console"| SB1["Spring Boot :8080"]
    end
    subgraph PROD["Packaged - one process"]
        B2["Browser"] -->|"http://localhost:8080"| SB2["Spring Boot :8080<br/>static files + /api"]
    end
```

`frontend/proxy.conf.json` (referenced from `angular.json` -> `serve.options.proxyConfig`):

```json
{
  "/api": {
    "target": "http://localhost:8080",
    "secure": false,
    "changeOrigin": false,
    "logLevel": "debug"
  },
  "/h2-console": {
    "target": "http://localhost:8080",
    "secure": false
  }
}
```

The browser only ever talks to port 4200. Cookies (`JSESSIONID`, `XSRF-TOKEN`) are set by responses that came "from 4200", so they belong to `localhost` and are sent back on the next call. Note that cookies ignore the port, which is why it also works if you mix ports while experimenting.

## 3.4 Executable WAR vs standalone Tomcat 10.1

The main class supports both:

```java
@SpringBootApplication
public class UserManagementApplication extends SpringBootServletInitializer {

    public static void main(String[] args) {
        SpringApplication.run(UserManagementApplication.class, args);
    }

    @Override
    protected SpringApplicationBuilder configure(SpringApplicationBuilder builder) {
        return builder.sources(UserManagementApplication.class);
    }
}
```

* `java -jar` calls `main()`. Spring Boot creates the embedded Tomcat and registers the `DispatcherServlet` itself.
* A standalone Tomcat finds `SpringBootServletInitializer` through the Servlet 3+ `ServletContainerInitializer` mechanism (Spring's `SpringServletContainerInitializer` scans for `WebApplicationInitializer`s). There is no `web.xml` at all. `configure()` tells Spring Boot which configuration class to start. This replaces the `web.xml` + `ContextLoaderListener` setup you know from classic Spring apps.

### Deploying to standalone Tomcat 10.1 (step by step)

1. Download Apache Tomcat **10.1.x** (zip) from tomcat.apache.org and unzip it, for example to `C:\tools\apache-tomcat-10.1.x`.
2. Make sure Tomcat runs on **Java 17+**: set `JAVA_HOME` to the JDK 17 before starting it (or create `bin\setenv.bat` with `set "JAVA_HOME=C:\path\to\jdk-17"`).
3. Decide where the H2 database should live. `./data/usermgmt` is relative to the *working directory of the Tomcat process*, which is unpredictable. Set an absolute path, e.g. in `bin\setenv.bat`:
   `set "SPRING_DATASOURCE_URL=jdbc:h2:file:C:/tools/um-data/usermgmt"`
   (Spring Boot maps environment variable `SPRING_DATASOURCE_URL` to `spring.datasource.url`.)
4. Copy `target\user-management.war` to `<tomcat>\webapps\`.
5. Start Tomcat: `bin\startup.bat` (Windows) or `bin/startup.sh`. Tomcat unpacks the WAR and the Spring Boot banner appears in `logs\catalina.<date>.log`.
6. Open **http://localhost:8080/user-management/**.

**Context path implications.** In Tomcat the WAR file name becomes the context path: `user-management.war` -> `/user-management`. Everything must work under that prefix:

* The Angular app is built with `<base href="/">`. `SpaWebConfig` rewrites it on the fly to `<base href="/user-management/">` using `request.getContextPath()` (see 4.9).
* Angular calls the API with **relative** URLs (`api/users`, no leading slash). The browser resolves them against the base href, so they become `/user-management/api/users` automatically.
* The session and CSRF cookies are issued with `Path=/user-management`.
* The H2 console is at `/user-management/h2-console`.
* Want the app at the root (`http://localhost:8080/`) instead? Rename the file to `ROOT.war` (after removing Tomcat's default `webapps/ROOT` folder).

You can simulate a context path without installing Tomcat:

```text
java -jar target/user-management.war --server.servlet.context-path=/user-management
```

### Why Tomcat 9 will not work

Spring Boot 3 is built on **Spring Framework 6** and **Jakarta EE 10**. In Jakarta EE 9+ every `javax.*` package was renamed to `jakarta.*` (`jakarta.servlet.http.HttpServletRequest`, `jakarta.persistence.Entity`, ...). Tomcat 9 implements Servlet 4.0 with the old `javax.servlet` package, so it cannot even load Spring Boot 3's servlet classes. **Tomcat 10.1** implements Servlet 6.0 (`jakarta.servlet`), which is exactly what Spring Boot 3.x requires. This is the same "javax to jakarta" migration you would face moving a WebSphere 8.5 (Java EE 6) app to a modern server.

# 4. Backend Walkthrough

## 4.1 The entity

```java
@Entity
@Table(name = "app_users")
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 50)
    private String username;

    @Column(nullable = false, unique = true, length = 100)
    private String email;

    @Column(name = "first_name", nullable = false, length = 50)
    private String firstName;

    @Column(name = "last_name", nullable = false, length = 50)
    private String lastName;

    @Column(name = "password_hash", nullable = false, length = 100)
    private String password;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Role role;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        createdAt = now;
        updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }
    // getters and setters ...
}
```

Points worth noticing:

* **Table name `app_users`**: `USER` is a reserved word in H2 (and several other databases).
* **`unique = true`** creates unique constraints when Hibernate generates the schema (`spring.jpa.hibernate.ddl-auto=update`). The service checks duplicates first to produce a friendly message; the constraint is the last line of defence against two simultaneous requests (handled as `409` by `DataIntegrityViolationException`).
* **`EnumType.STRING`** stores `ADMIN`/`USER` as text. The default `ORDINAL` would store 0/1 and break silently if someone reorders the enum.
* **`@PrePersist` / `@PreUpdate`** are JPA lifecycle callbacks. They fire when Hibernate *flushes* SQL - not when you call the setter. Spring Data's `@CreatedDate`/`@LastModifiedDate` with `@EnableJpaAuditing` is the alternative; it is more useful when you also want `@CreatedBy` from the security context.
* Legacy comparison: this replaces a `.hbm.xml` mapping file plus a POJO. The annotations *are* the mapping.

## 4.2 The repository

```java
public interface UserRepository extends JpaRepository<User, Long> {

    Optional<User> findByUsername(String username);

    boolean existsByUsernameIgnoreCase(String username);

    boolean existsByEmailIgnoreCase(String email);

    boolean existsByEmailIgnoreCaseAndIdNot(String email, Long id);

    @Query("""
            select u from User u
            where lower(u.username)  like lower(concat('%', :term, '%'))
               or lower(u.email)     like lower(concat('%', :term, '%'))
               or lower(u.firstName) like lower(concat('%', :term, '%'))
               or lower(u.lastName)  like lower(concat('%', :term, '%'))
            """)
    Page<User> search(@Param("term") String term, Pageable pageable);
}
```

There is **no implementation class**. At startup Spring Data creates a proxy that implements the interface:

* `JpaRepository` gives you `findById`, `findAll(Pageable)`, `save`, `saveAndFlush`, `delete`, `count`, ... for free.
* **Derived queries**: Spring parses the method name. `existsByEmailIgnoreCaseAndIdNot(email, id)` becomes roughly `select count(*) > 0 from app_users where upper(email) = upper(?) and id <> ?`. Used on update: "is this email used by *another* user?"
* **`@Query`** with JPQL for the search, because a derived name for four OR-ed `LIKE`s would be unreadable. JPQL talks about the entity (`User`, `u.firstName`), not the table (`app_users`, `first_name`).
* **Paging**: pass a `Pageable` (page number, size, sort) and return `Page<T>`. Spring Data runs two queries: the `select ... limit/offset` and a `count(*)`. You never write `ROWNUM`/`OFFSET` SQL by hand.

Legacy comparison: this is your `UserDAO` + `UserDAOImpl` with `getConnection()`, `PreparedStatement`, `ResultSet` mapping and `closeConnectionStatementAndResultSet()` in `finally` - all generated. When you need raw SQL you can still use `@Query(nativeQuery = true)` or `JdbcTemplate`.

## 4.3 DTOs - and why we never expose the entity

Request DTOs are Java **records** with Bean Validation annotations:

```java
public record CreateUserRequest(
        @NotBlank @Size(min = 3, max = 50)
        @Pattern(regexp = ValidationRules.USERNAME_PATTERN, message = ValidationRules.USERNAME_MESSAGE)
        String username,

        @NotBlank @Email @Size(max = 100)
        String email,

        @NotBlank @Size(max = 50)
        String firstName,

        @NotBlank @Size(max = 50)
        String lastName,

        @NotBlank @Size(min = 8, max = 64)
        @Pattern(regexp = ValidationRules.PASSWORD_PATTERN, message = ValidationRules.PASSWORD_MESSAGE)
        String password,

        @NotNull
        Role role,

        Boolean active) {
}
```

```java
public final class ValidationRules {
    public static final String USERNAME_PATTERN = "^[a-zA-Z0-9._-]+$";
    public static final String USERNAME_MESSAGE = "may contain only letters, digits, dot, underscore and hyphen";
    public static final String PASSWORD_PATTERN = "^(?=.*[A-Za-z])(?=.*\\d).+$";
    public static final String PASSWORD_MESSAGE = "must contain at least one letter and one digit";
}
```

The response DTO deliberately has **no password field**:

```java
public record UserResponse(Long id, String username, String email, String firstName, String lastName,
                           Role role, boolean active, Instant createdAt, Instant updatedAt) {
}
```

The other DTOs: `UpdateUserRequest` (no username - usernames are immutable; optional `newPassword`), `UpdateProfileRequest` (email and names only - users cannot change their own role), `ChangePasswordRequest`, `StatusUpdateRequest`, `LoginRequest`, `PageResponse<T>` and `ApiError`.

**Why not just return/accept the `User` entity?**

1. **Security** - serializing the entity would leak `password` (the hash). Accepting the entity would allow *mass assignment*: a user posting `{"role":"ADMIN"}` to their profile endpoint.
2. **Different shapes per use case** - create needs a password, update does not; profile update must not touch role.
3. **Stable API** - you can rename a column or add a relation without breaking the JSON contract.
4. **No lazy-loading surprises** - Jackson touching a lazy JPA relation outside a transaction throws `LazyInitializationException` (we set `spring.jpa.open-in-view=false`, so this would really happen).

`PageResponse` exists because serializing Spring's `PageImpl` directly produces an unstable JSON structure (Spring Data even logs a warning about it). We control the shape:

```java
public record PageResponse<T>(List<T> content, int page, int size, long totalElements,
                              int totalPages, boolean first, boolean last) {
}
```

## 4.4 The hand-written mapper

```java
@Component
public class UserMapper {

    public UserResponse toResponse(User user) {
        return new UserResponse(user.getId(), user.getUsername(), user.getEmail(), user.getFirstName(),
                user.getLastName(), user.getRole(), user.isActive(), user.getCreatedAt(), user.getUpdatedAt());
    }

    public User toEntity(CreateUserRequest request) {
        User user = new User();
        user.setUsername(request.username().trim());
        user.setEmail(request.email().trim());
        user.setFirstName(request.firstName().trim());
        user.setLastName(request.lastName().trim());
        user.setRole(request.role());
        user.setActive(request.active() == null || request.active());
        return user;
    }

    public void updateEntity(User user, UpdateUserRequest request) { /* email, names, role, active */ }

    public void updateEntity(User user, UpdateProfileRequest request) { /* email and names only */ }

    public PageResponse<UserResponse> toPageResponse(Page<User> page) { /* loop + new PageResponse */ }
}
```

Hand-written mapping is boring but completely transparent: you can set a breakpoint, and the compiler tells you when a field is missing. MapStruct generates exactly this kind of code at compile time; it pays off when you have dozens of DTOs. Notice that the mapper never touches the password - hashing is a business decision and lives in the service.

## 4.5 Services - business rules and transactions

```java
@Service
@Transactional(readOnly = true)
public class UserService {

    private final UserRepository userRepository;
    private final UserMapper userMapper;
    private final PasswordEncoder passwordEncoder;

    public UserService(UserRepository userRepository, UserMapper userMapper, PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.userMapper = userMapper;
        this.passwordEncoder = passwordEncoder;
    }

    public PageResponse<UserResponse> getUsers(String search, Pageable pageable) {
        Page<User> page;
        if (StringUtils.hasText(search)) {
            page = userRepository.search(search.trim(), pageable);
        } else {
            page = userRepository.findAll(pageable);
        }
        return userMapper.toPageResponse(page);
    }

    @Transactional
    public UserResponse createUser(CreateUserRequest request) {
        if (userRepository.existsByUsernameIgnoreCase(request.username().trim())) {
            throw new DuplicateResourceException("username", "Username '" + request.username() + "' is already taken");
        }
        if (userRepository.existsByEmailIgnoreCase(request.email().trim())) {
            throw new DuplicateResourceException("email", "Email '" + request.email() + "' is already registered");
        }
        User user = userMapper.toEntity(request);
        user.setPassword(passwordEncoder.encode(request.password()));
        return userMapper.toResponse(userRepository.save(user));
    }

    @Transactional
    public UserResponse updateUser(Long id, UpdateUserRequest request, String currentUsername) {
        User user = findUser(id);
        boolean isSelf = user.getUsername().equals(currentUsername);
        if (isSelf && !request.active()) {
            throw new BusinessRuleException("You cannot deactivate your own account");
        }
        if (isSelf && request.role() != user.getRole()) {
            throw new BusinessRuleException("You cannot change your own role");
        }
        if (userRepository.existsByEmailIgnoreCaseAndIdNot(request.email().trim(), id)) {
            throw new DuplicateResourceException("email", "Email '" + request.email() + "' is already registered");
        }
        userMapper.updateEntity(user, request);
        if (StringUtils.hasText(request.newPassword())) {
            user.setPassword(passwordEncoder.encode(request.newPassword()));
        }
        return userMapper.toResponse(userRepository.saveAndFlush(user));
    }

    @Transactional
    public void deleteUser(Long id, String currentUsername) {
        User user = findUser(id);
        if (user.getUsername().equals(currentUsername)) {
            throw new BusinessRuleException("You cannot delete your own account");
        }
        userRepository.delete(user);
    }

    private User findUser(Long id) {
        return userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("User with id " + id + " not found"));
    }
}
```

**Transactions.** `@Transactional` on a Spring bean works through a proxy: the caller actually calls a generated subclass that opens a transaction, calls your method, and commits (or rolls back on a `RuntimeException`). This is the same idea as **container-managed transactions** on an EJB session bean (`TransactionAttribute REQUIRED`), but without an EJB container: the transaction manager is a plain bean (`JpaTransactionManager` here; it can also be JTA). The class-level `readOnly = true` is a safe default for queries (Hibernate skips dirty checking); write methods override it with plain `@Transactional`.

**Dirty checking.** In `updateUser` there is no explicit `UPDATE` statement. The entity was loaded inside the transaction, so Hibernate tracks it; at commit it compares fields and issues the `UPDATE` itself. We call `saveAndFlush` only to force that flush *before* building the response, so the `@PreUpdate` callback has already set the new `updatedAt` that we return. (Without the flush, the response would carry the old timestamp - a subtle bug this project actually had during development.)

**Business rules live here**, not in the controller and not in the UI. "An admin can't delete themselves" is enforced in `deleteUser`; the UI is free to show the button. The service receives the current username as a plain `String` so it stays easy to unit-test without any security context.

**Exceptions as control flow for errors.** The service throws domain exceptions (`ResourceNotFoundException`, `DuplicateResourceException`, `BusinessRuleException`, `InvalidPasswordException`). It knows nothing about HTTP; the global exception handler translates them to status codes.

`ProfileService` follows the same pattern. The password change verifies the current password with the encoder:

```java
@Transactional
public void changePassword(String username, ChangePasswordRequest request) {
    User user = findByUsername(username);
    if (!passwordEncoder.matches(request.currentPassword(), user.getPassword())) {
        throw new InvalidPasswordException("Current password is incorrect");
    }
    user.setPassword(passwordEncoder.encode(request.newPassword()));
}
```

## 4.6 Controllers - HTTP in, HTTP out

```java
@RestController
@RequestMapping("/api/users")
@PreAuthorize("hasRole('ADMIN')")
public class UserController {

    private final UserService userService;

    public UserController(UserService userService) {
        this.userService = userService;
    }

    @GetMapping
    public PageResponse<UserResponse> getUsers(
            @RequestParam(required = false) String search,
            @PageableDefault(size = 10, sort = "username", direction = Sort.Direction.ASC) Pageable pageable) {
        return userService.getUsers(search, pageable);
    }

    @GetMapping("/{id}")
    public UserResponse getUser(@PathVariable Long id) {
        return userService.getUser(id);
    }

    @PostMapping
    public ResponseEntity<UserResponse> createUser(@Valid @RequestBody CreateUserRequest request) {
        UserResponse created = userService.createUser(request);
        URI location = ServletUriComponentsBuilder.fromCurrentRequest()
                .path("/{id}").buildAndExpand(created.id()).toUri();
        return ResponseEntity.created(location).body(created);
    }

    @PutMapping("/{id}")
    public UserResponse updateUser(@PathVariable Long id, @Valid @RequestBody UpdateUserRequest request,
                                   Authentication authentication) {
        return userService.updateUser(id, request, authentication.getName());
    }

    @PatchMapping("/{id}/status")
    public UserResponse updateStatus(@PathVariable Long id, @Valid @RequestBody StatusUpdateRequest request,
                                     Authentication authentication) {
        return userService.updateStatus(id, request.active(), authentication.getName());
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteUser(@PathVariable Long id, Authentication authentication) {
        userService.deleteUser(id, authentication.getName());
        return ResponseEntity.status(HttpStatus.NO_CONTENT).build();
    }
}
```

What Spring does for you here, compared with a servlet:

| Concern | Servlet / Handler style | Spring MVC |
|---------|-------------------------|------------|
| URL routing | `web.xml` `<servlet-mapping>` + `if (action.equals(...))` | `@RequestMapping`, `@GetMapping("/{id}")` |
| Reading input | `request.getParameter("id")`, `Integer.parseInt` | `@PathVariable Long id`, `@RequestParam`, `@RequestBody` (Jackson) |
| Paging params | manual parsing | `Pageable` built from `?page=0&size=10&sort=email,desc` |
| Validation | hand-written `if` checks | `@Valid` -> `MethodArgumentNotValidException` -> 400 |
| Output | `response.getWriter().write(json)` or forward to JSP | return an object, Jackson writes JSON |
| Status codes | `response.setStatus(201)` | `ResponseEntity.created(uri)`, `noContent()` |
| Current user | `request.getSession().getAttribute("user")` | `Authentication` parameter injected by Spring Security |

Status codes used: `200` for reads/updates, `201 Created` + `Location` header for create, `204 No Content` for delete/password change/logout.

**Sorting safety.** The client can send any `sort=` property. An unknown one (`sort=nope,asc`) raises `PropertyReferenceException`, which the exception handler maps to `400` instead of `500`. `spring.data.web.pageable.max-page-size=100` stops a client from asking for a million rows.

## 4.7 One JSON error format - the global exception handler

Every error response has the same shape:

```json
{
  "timestamp": "2026-12-08T20:34:37.428Z",
  "status": 400,
  "error": "Bad Request",
  "message": "Validation failed",
  "path": "/api/users",
  "fieldErrors": {
    "username": "size must be between 3 and 50",
    "email": "must be a well-formed email address"
  }
}
```

```java
@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiError> handleValidation(MethodArgumentNotValidException ex, HttpServletRequest request) {
        Map<String, String> fieldErrors = new LinkedHashMap<>();
        for (FieldError error : ex.getBindingResult().getFieldErrors()) {
            fieldErrors.putIfAbsent(error.getField(), error.getDefaultMessage());
        }
        return build(HttpStatus.BAD_REQUEST, "Validation failed", request, fieldErrors);
    }

    @ExceptionHandler(DuplicateResourceException.class)
    public ResponseEntity<ApiError> handleDuplicate(DuplicateResourceException ex, HttpServletRequest request) {
        return build(HttpStatus.CONFLICT, ex.getMessage(), request, Map.of(ex.getField(), ex.getMessage()));
    }

    @ExceptionHandler(BusinessRuleException.class)
    public ResponseEntity<ApiError> handleBusinessRule(BusinessRuleException ex, HttpServletRequest request) {
        return build(HttpStatus.CONFLICT, ex.getMessage(), request, Map.of());
    }

    @ExceptionHandler(AuthenticationException.class)
    public ResponseEntity<ApiError> handleAuthentication(AuthenticationException ex, HttpServletRequest request) {
        return build(HttpStatus.UNAUTHORIZED, "Invalid username or password", request, Map.of());
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<ApiError> handleAccessDenied(AccessDeniedException ex, HttpServletRequest request) {
        return build(HttpStatus.FORBIDDEN, "You do not have permission to perform this action", request, Map.of());
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiError> handleUnexpected(Exception ex, HttpServletRequest request) {
        LOGGER.error("Unexpected error on {}", request.getRequestURI(), ex);
        return build(HttpStatus.INTERNAL_SERVER_ERROR, "Unexpected server error", request, Map.of());
    }
    // plus: ResourceNotFound -> 404, InvalidPassword -> 400, DisabledException -> 401,
    // malformed JSON / bad sort / type mismatch -> 400, 405, NoResourceFound -> 404,
    // DataIntegrityViolation -> 409
}
```

| Exception | HTTP | Why |
|-----------|------|-----|
| `MethodArgumentNotValidException` (from `@Valid`) | 400 | Client sent invalid data; `fieldErrors` lists each field |
| `HttpMessageNotReadableException`, `MethodArgumentTypeMismatchException`, `PropertyReferenceException` | 400 | Broken JSON, `/api/users/abc`, unknown sort field |
| `InvalidPasswordException` | 400 | Wrong current password, reported on field `currentPassword` |
| `AuthenticationException` / `DisabledException` | 401 | Wrong credentials / deactivated account at login |
| `AccessDeniedException` | 403 | `@PreAuthorize` refused |
| `ResourceNotFoundException`, `NoResourceFoundException` | 404 | Unknown id, unknown `/api/...` path |
| `DuplicateResourceException` | 409 | Username/email already exists |
| `BusinessRuleException` | 409 | The request conflicts with the current state (self delete/deactivate/role change) |
| `DataIntegrityViolationException` | 409 | DB unique constraint hit (race condition) |
| anything else | 500 | Logged with stack trace; client gets a generic message |

**`ApiError` record vs Spring's `ProblemDetail`.** Spring 6 has built-in support for RFC 9457 "Problem Details" (`ProblemDetail`, content type `application/problem+json`, fields `type`, `title`, `status`, `detail`, `instance`). It is the standard and a good choice for public APIs. This project uses a small `ApiError` record instead because (1) the fields are self-explanatory for learning (`message`, `path`, `fieldErrors`), (2) the *security* layer (401/403 written by filters, outside Spring MVC) must produce the exact same JSON, and with a plain record that is just `objectMapper.writeValue(...)`. Switching is a nice exercise.

Note that 401/403 errors raised by **filters** (not controllers) never reach `@RestControllerAdvice`, because the advice only covers exceptions thrown inside the `DispatcherServlet`. That is why the security package has its own `JsonAuthenticationEntryPoint` and `JsonAccessDeniedHandler` (chapter 5).

## 4.8 Password hashing

```java
@Bean
public PasswordEncoder passwordEncoder() {
    return new BCryptPasswordEncoder();
}
```

* **BCrypt** is a deliberately slow, salted, adaptive hash. Each hash contains its own random salt and cost factor: `$2a$10$N9qo8uLOickgx2ZMRZoMye...` (`2a` = algorithm, `10` = 2^10 rounds).
* Hashing the same password twice gives **different** strings; therefore you never compare hashes with `equals`. You call `passwordEncoder.matches(raw, hash)`.
* The hash is one-way. "Forgot password" features reset passwords; they cannot reveal them.
* Look at the `PASSWORD_HASH` column in the H2 console to see real BCrypt hashes.

## 4.9 Serving the SPA - static files and the deep-link fallback

```java
@Configuration
public class SpaWebConfig implements WebMvcConfigurer {

    private static final String INDEX_HTML = "index.html";

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler("/**")
                .addResourceLocations("classpath:/static/")
                .resourceChain(false)
                .addResolver(new SpaFallbackResolver())
                .addTransformer(new BaseHrefTransformer());
    }

    static class SpaFallbackResolver extends PathResourceResolver {

        @Override
        protected Resource getResource(String resourcePath, Resource location) throws IOException {
            Resource requested = location.createRelative(resourcePath);
            if (!resourcePath.isEmpty() && requested.exists() && requested.isReadable()) {
                return requested;
            }
            if (resourcePath.startsWith("api/") || resourcePath.startsWith("h2-console")) {
                return null;
            }
            String lastSegment = resourcePath.substring(resourcePath.lastIndexOf('/') + 1);
            if (lastSegment.contains(".")) {
                return null;
            }
            Resource index = location.createRelative(INDEX_HTML);
            return index.exists() ? index : null;
        }
    }

    static class BaseHrefTransformer implements ResourceTransformer {

        @Override
        public Resource transform(HttpServletRequest request, Resource resource,
                                  ResourceTransformerChain chain) throws IOException {
            Resource transformed = chain.transform(request, resource);
            if (!INDEX_HTML.equals(transformed.getFilename())) {
                return transformed;
            }
            String html = new String(transformed.getContentAsByteArray(), StandardCharsets.UTF_8);
            String baseHref = request.getContextPath() + "/";
            html = html.replace("<base href=\"/\">", "<base href=\"" + baseHref + "\">");
            return new TransformedResource(transformed, html.getBytes(StandardCharsets.UTF_8));
        }
    }
}
```

**The problem.** Angular routes like `/users/5/edit` exist only in the browser. When you press F5 on that page, the browser asks the *server* for `/users/5/edit`. There is no such file, so without help the server returns 404.

**The fix.** The resource resolver tries the real file first (`main-ABC.js` exists -> serve it). If it does not exist:

* paths under `api/` and `h2-console` are never rewritten - an unknown API URL must be a JSON 404, not an HTML page;
* paths whose last segment contains a dot (`/missing.js`, `/favicon.png`) are treated as files -> real 404;
* everything else (`/users/5/edit`, `/profile/password`) gets `index.html`. Angular starts, reads the URL, and its router shows the right page.

The **transformer** rewrites `<base href="/">` to include the servlet context path, so the same build works at `/` (java -jar) and at `/user-management/` (standalone Tomcat). Legacy comparison: this is the job a `<error-page><error-code>404</error-code><location>/index.html</location></error-page>` or an Apache `mod_rewrite` rule would do, but more precise.

## 4.10 Seed data

```java
@Component
public class DataSeeder implements CommandLineRunner {

    @Override
    @Transactional
    public void run(String... args) {
        if (userRepository.count() > 0) {
            LOGGER.info("Users table already has data - skipping seed");
            return;
        }
        List<User> users = new ArrayList<>();
        users.add(newUser("admin", "System", "Administrator", "admin123", Role.ADMIN));
        users.add(newUser("alice", "Alice", "Anderson", "alice123", Role.USER));
        users.add(newUser("bob", "Bob", "Builder", "bob123", Role.USER));
        String samplePasswordHash = passwordEncoder.encode("password1");
        // 22 sample users "charlie.brown" ... "xavier.woods", every 7th inactive
        userRepository.saveAll(users);
    }
}
```

`CommandLineRunner` beans run once after the application context has started - comparable to a `ServletContextListener.contextInitialized()` or a startup servlet with `load-on-startup`. "Seed only if empty" makes it idempotent, so restarts keep your changes. Note that `bob123` is only six characters: seed data bypasses validation because validation is applied to *incoming requests* (DTOs), not to entities. If Bob changes his password, the new one must satisfy the 8-character rule.

## 4.11 Configuration - application.properties

```properties
spring.application.name=user-management

server.port=8080
server.servlet.session.timeout=30m
server.servlet.session.cookie.http-only=true
server.servlet.session.cookie.same-site=lax

spring.datasource.url=jdbc:h2:file:./data/usermgmt
spring.datasource.username=sa
spring.datasource.password=

spring.jpa.hibernate.ddl-auto=update
spring.jpa.open-in-view=false
spring.jpa.show-sql=false

spring.h2.console.enabled=true
spring.h2.console.path=/h2-console

spring.data.web.pageable.max-page-size=100
```

* `ddl-auto=update` lets Hibernate create/alter tables from the entities. Fine for learning; production uses migration scripts (Flyway/Liquibase - the modern version of your dated `CPL_Release-...sql` scripts).
* `open-in-view=false` closes the persistence context when the service method returns, which forces you to map everything to DTOs inside the transaction - good discipline.
* Any property can be overridden without rebuilding: `java -jar app.war --server.port=9090`, or environment variable `SERVER_PORT=9090`.
* The tests use `src/test/resources/application.properties` with an **in-memory** H2 (`jdbc:h2:mem:testdb`), so tests never touch your real data.

### The H2 console (development only)

Open **http://localhost:8080/h2-console** and use:

| Field | Value |
|-------|-------|
| JDBC URL | `jdbc:h2:file:./data/usermgmt` |
| User Name | `sa` |
| Password | *(empty)* |

Then try `SELECT id, username, email, role, active, password_hash FROM app_users ORDER BY id;`

The console is a full SQL client with no login of its own beyond the DB password. It is enabled here **for learning only**: never enable it in production (`spring.h2.console.enabled=false`). The security config also had to relax two things for it: CSRF is ignored for `/h2-console/**` and frames are allowed from the same origin (the console UI uses frames).

## 4.12 Tests

`UserServiceTest` is a plain **unit test** with Mockito - no Spring context, runs in milliseconds:

```java
@Test
void adminCannotDeleteThemselves() {
    User admin = new User();
    admin.setId(1L);
    admin.setUsername("admin");
    when(userRepository.findById(1L)).thenReturn(Optional.of(admin));

    assertThatThrownBy(() -> userService.deleteUser(1L, "admin"))
            .isInstanceOf(BusinessRuleException.class)
            .hasMessage("You cannot delete your own account");
    verify(userRepository, never()).delete(any());
}
```

`UserApiSecurityTest` boots the full application (`@SpringBootTest` + `@AutoConfigureMockMvc`) against in-memory H2 and sends HTTP requests through the **real security filter chain** without opening a port:

```java
@Test
@WithMockUser(username = "admin", roles = "ADMIN")
void postWithoutCsrfTokenIsRejected() throws Exception {
    mockMvc.perform(post("/api/users")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(NEW_USER_JSON.formatted("nocsrf", "nocsrf")))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.message").value("Invalid or missing CSRF token"));
}

@Test
@WithMockUser(username = "admin", roles = "ADMIN")
void invalidPayloadReturns400WithFieldErrors() throws Exception {
    mockMvc.perform(post("/api/users").with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(invalid))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.fieldErrors.username").exists());
}
```

| Test | Proves |
|------|--------|
| `anonymousCallGets401Json` | No session -> 401 JSON, not a redirect to a login page |
| `normalUserGets403OnAdminEndpoint` | `@PreAuthorize` blocks ROLE_USER |
| `adminCanListUsersPaged` | Paging works and `password` is never in the JSON |
| `postWithoutCsrfTokenIsRejected` | CSRF protection is active |
| `invalidPayloadReturns400WithFieldErrors` | Bean Validation + field error map |
| `adminCreatesUserThenDuplicateIs409` | 201 + `Location`, then 409 with field error |
| `loginWithSeededAdminCreatesSessionUsableForMe` | Real login with BCrypt, session reused for `/me` |
| `loginWithWrongPasswordIs401` | Bad credentials -> 401 JSON |

`@WithMockUser` puts a fake authenticated user into the security context; `.with(csrf())` adds a valid CSRF token. Run them with `mvnw test` (add `-DskipFrontend` to avoid the Angular build).

# 5. Security Deep Dive

## 5.1 The filter chain - you already know this pattern

Spring Security is "just" a servlet `Filter` (`DelegatingFilterProxy` -> `FilterChainProxy`) that runs an ordered list of its own filters before your request reaches the `DispatcherServlet`. In the legacy app you wrote `AdminAuthorizationFilter`, `CSRFFilter`, `SSMFilter` and listed them in `web.xml`. Here they are configured in one Java class.

```mermaid
flowchart TB
    R["HTTP request"] --> A["SecurityContextHolderFilter<br/>loads SecurityContext from HttpSession"]
    A --> B["CsrfFilter<br/>POST/PUT/PATCH/DELETE must carry a valid X-XSRF-TOKEN"]
    B --> C["LogoutFilter<br/>handles POST /api/auth/logout"]
    C --> D["AnonymousAuthenticationFilter"]
    D --> E["ExceptionTranslationFilter<br/>turns security exceptions into 401/403 JSON"]
    E --> F["AuthorizationFilter<br/>URL rules: /api/** authenticated"]
    F --> G["DispatcherServlet -> @PreAuthorize -> controller"]
```

## 5.2 SecurityConfig line by line

```java
@Configuration
@EnableMethodSecurity
public class SecurityConfig {

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http,
                                                   JsonAuthenticationEntryPoint authenticationEntryPoint,
                                                   JsonAccessDeniedHandler accessDeniedHandler,
                                                   SecurityContextRepository securityContextRepository)
            throws Exception {
        http
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(antMatcher("/api/auth/login"), antMatcher("/api/auth/csrf")).permitAll()
                        .requestMatchers(antMatcher("/api/**")).authenticated()
                        .anyRequest().permitAll())
                .csrf(csrf -> csrf
                        .csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse())
                        .csrfTokenRequestHandler(new SpaCsrfTokenRequestHandler())
                        .ignoringRequestMatchers(antMatcher("/h2-console/**")))
                .headers(headers -> headers.frameOptions(frame -> frame.sameOrigin()))
                .securityContext(context -> context.securityContextRepository(securityContextRepository))
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint(authenticationEntryPoint)
                        .accessDeniedHandler(accessDeniedHandler))
                .logout(logout -> logout
                        .logoutUrl("/api/auth/logout")
                        .logoutSuccessHandler(new HttpStatusReturningLogoutSuccessHandler(HttpStatus.NO_CONTENT))
                        .deleteCookies("JSESSIONID"))
                .formLogin(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable);
        return http.build();
    }

    @Bean
    public SecurityContextRepository securityContextRepository() {
        return new HttpSessionSecurityContextRepository();
    }

    @Bean
    public AuthenticationManager authenticationManager(UserDetailsService userDetailsService,
                                                       PasswordEncoder passwordEncoder) {
        DaoAuthenticationProvider provider = new DaoAuthenticationProvider();
        provider.setUserDetailsService(userDetailsService);
        provider.setPasswordEncoder(passwordEncoder);
        return new ProviderManager(provider);
    }
}
```

| Line | Meaning |
|------|---------|
| `@EnableMethodSecurity` | Activates `@PreAuthorize` on beans (a proxy checks the expression before the method runs) |
| `permitAll()` for login and csrf | You must be able to log in without being logged in |
| `/api/**` `authenticated()` | Every other API call needs a session. Fine-grained role checks are done with `@PreAuthorize` on the controller |
| `anyRequest().permitAll()` | Static files and SPA routes (`/`, `/users/5/edit`, `/main-X.js`) are public. They contain no data - the data comes from the protected API |
| `antMatcher(...)` | Explicit Ant-style matchers. Because the H2 console registers a **second servlet**, Spring Security 6 refuses plain string patterns as ambiguous ("is this an MVC pattern or not?") |
| `CookieCsrfTokenRepository.withHttpOnlyFalse()` | Store the CSRF token in a cookie named `XSRF-TOKEN` that JavaScript is allowed to read |
| `SpaCsrfTokenRequestHandler` | Accept the raw token from the header, and make sure the cookie is always issued (5.4) |
| `ignoringRequestMatchers(h2-console)` | The H2 console's own forms do not know about our token |
| `frameOptions sameOrigin` | Default is `DENY` (anti clickjacking); the H2 console needs frames |
| `securityContextRepository(HttpSession...)` | Where the logged-in user is stored between requests: the HTTP session |
| `authenticationEntryPoint` | What to do when an anonymous user hits a protected URL: 401 JSON (default would be a redirect to a login page or a browser Basic-auth popup) |
| `accessDeniedHandler` | Logged in but not allowed, or CSRF token missing: 403 JSON |
| `logout(...)` | Spring's `LogoutFilter` handles `POST /api/auth/logout`: invalidates the session, clears the security context, deletes the CSRF token, returns 204 |
| `formLogin/httpBasic disable` | We have our own JSON login endpoint |
| `DaoAuthenticationProvider` | Loads the user with `UserDetailsService`, checks the password with BCrypt, checks `enabled`/locked flags |

## 5.3 Session-based login in a REST controller

```java
@PostMapping("/login")
public UserResponse login(@Valid @RequestBody LoginRequest loginRequest,
                          HttpServletRequest request, HttpServletResponse response) {
    Authentication authentication = authenticationManager.authenticate(
            UsernamePasswordAuthenticationToken.unauthenticated(loginRequest.username(), loginRequest.password()));

    if (request.getSession(false) != null) {
        request.changeSessionId();
    }
    SecurityContext context = securityContextHolderStrategy.createEmptyContext();
    context.setAuthentication(authentication);
    securityContextHolderStrategy.setContext(context);
    securityContextRepository.saveContext(context, request, response);

    return profileService.getProfile(authentication.getName());
}
```

Step by step:

1. `authenticationManager.authenticate(...)` -> `DaoAuthenticationProvider` -> `DatabaseUserDetailsService.loadUserByUsername` -> BCrypt `matches`. Wrong password throws `BadCredentialsException`; an inactive user throws `DisabledException`. Both become `401` in the exception handler.
2. **Session fixation protection**: `request.changeSessionId()` (Servlet 3.1) gives the existing session a new id. An attacker who planted a known session id before login cannot ride on the authenticated session. (Spring's `sessionManagement().sessionFixation()` setting does this only for Spring's own login filters like `formLogin`; with a controller-based login we do it explicitly.)
3. Store the `SecurityContext` in the `HttpSession` via `HttpSessionSecurityContextRepository`. Since Spring Security 6 this save is **explicit** - nothing is persisted automatically.
4. On every later request `SecurityContextHolderFilter` loads it back from the session. Your controller receives it as the `Authentication` parameter.

`DatabaseUserDetailsService` adapts our entity to Spring's `UserDetails`:

```java
return org.springframework.security.core.userdetails.User.withUsername(user.getUsername())
        .password(user.getPassword())
        .roles(user.getRole().name())
        .disabled(!user.isActive())
        .build();
```

`.roles("ADMIN")` creates the authority `ROLE_ADMIN`; `hasRole('ADMIN')` checks for exactly that. Legacy comparison: `session.setAttribute("user", userBean)` after checking the password in a DAO - the same idea, but standardized, with fixation protection and a single place (`SecurityContext`) to ask "who is calling?".

## 5.4 CSRF with a single-page app

**The attack.** You are logged in (the browser holds `JSESSIONID`). You visit `evil.example` which contains a hidden form that `POST`s to `http://localhost:8080/api/users/3` with `DELETE` semantics. The browser attaches your cookie. Without CSRF protection, the server would obey.

**The defence (double submit / cookie-to-header).**

1. The server puts a random token in a cookie `XSRF-TOKEN` (readable by JavaScript, `HttpOnly=false`).
2. For every state-changing request (`POST`, `PUT`, `PATCH`, `DELETE`), the client must copy the token into the header `X-XSRF-TOKEN`.
3. `CsrfFilter` compares header and cookie. Code on `evil.example` cannot read cookies of `localhost:8080` (same-origin policy), so it cannot produce the header -> `403`.

**Angular does step 2 automatically.** Its built-in `HttpXsrfInterceptor` reads the cookie and adds the header for mutating requests to relative/same-origin URLs. We configure the names explicitly (they are also Angular's defaults):

```typescript
provideHttpClient(
  withXsrfConfiguration({ cookieName: 'XSRF-TOKEN', headerName: 'X-XSRF-TOKEN' }),
  withInterceptors([authInterceptor])
)
```

**The SPA request handler.** Spring Security 6 by default protects against the BREACH attack by sending a *masked* (XOR-encoded, different every request) token to the page and expecting the masked form back. Angular, however, sends the raw cookie value. This handler (from the Spring Security reference, "Single-Page Applications") accepts the raw value from the header and still uses masking for form parameters:

```java
public final class SpaCsrfTokenRequestHandler implements CsrfTokenRequestHandler {

    private final CsrfTokenRequestHandler plain = new CsrfTokenRequestAttributeHandler();
    private final CsrfTokenRequestHandler xor = new XorCsrfTokenRequestAttributeHandler();

    @Override
    public void handle(HttpServletRequest request, HttpServletResponse response, Supplier<CsrfToken> csrfToken) {
        this.xor.handle(request, response, csrfToken);
        csrfToken.get();
    }

    @Override
    public String resolveCsrfTokenValue(HttpServletRequest request, CsrfToken csrfToken) {
        String headerValue = request.getHeader(csrfToken.getHeaderName());
        if (StringUtils.hasText(headerValue)) {
            return this.plain.resolveCsrfTokenValue(request, csrfToken);
        }
        return this.xor.resolveCsrfTokenValue(request, csrfToken);
    }
}
```

`csrfToken.get()` in `handle` forces the (normally lazy, "deferred") token to load on every request, which makes `CookieCsrfTokenRepository` write the `XSRF-TOKEN` cookie if it is missing. Without this line, the cookie would only appear after something read the token.

**Why `GET /api/auth/csrf` exists.** On logout, Spring's `CsrfLogoutHandler` deletes the token cookie. Before the *next* login `POST`, the SPA needs a fresh cookie. `AuthService.login()` therefore first calls `GET /api/auth/csrf` (returns 204; its only purpose is that the response carries a new `XSRF-TOKEN` cookie), then posts the credentials. curl scripts do the same.

**Why not just disable CSRF?** Many tutorials do `csrf().disable()` because they use JWT in an `Authorization` header, which browsers never attach automatically. With **cookies** you need CSRF protection. `SameSite=Lax` on the session cookie (configured in `application.properties`) is a second layer of defence, not a replacement.

## 5.5 401 vs 403 - two JSON handlers

```java
@Component
public class JsonAuthenticationEntryPoint implements AuthenticationEntryPoint {

    @Override
    public void commence(HttpServletRequest request, HttpServletResponse response,
                         AuthenticationException authException) throws IOException {
        ApiError body = ApiError.of(HttpStatus.UNAUTHORIZED.value(), HttpStatus.UNAUTHORIZED.getReasonPhrase(),
                "Authentication required", request.getRequestURI());
        response.setStatus(HttpStatus.UNAUTHORIZED.value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        objectMapper.writeValue(response.getOutputStream(), body);
    }
}
```

* **401 Unauthorized** = "I don't know who you are" (no session, session expired). The SPA reacts by going to the login page.
* **403 Forbidden** = "I know who you are, and you may not do this" (USER calling an admin endpoint) - or "your request lacks a valid CSRF token". `JsonAccessDeniedHandler` distinguishes the two in its message. The SPA shows a toast and stays where it is.

## 5.6 Method security

```java
@RestController
@RequestMapping("/api/users")
@PreAuthorize("hasRole('ADMIN')")
public class UserController { ... }
```

Putting `@PreAuthorize` on the class applies it to every method. URL rules (`/api/**` authenticated) and method rules (`hasRole('ADMIN')`) are complementary: URL rules are coarse and central; method rules sit next to the code they protect and also work if the method is called from somewhere other than HTTP. The denial (`AccessDeniedException`) is thrown inside the `DispatcherServlet`, so it is caught by `GlobalExceptionHandler.handleAccessDenied` -> 403 JSON.

# 6. Frontend Walkthrough

## 6.1 Project structure

```text
frontend/
 |-- angular.json          build config (outputPath dist/frontend, styles incl. Bootstrap CSS, proxyConfig)
 |-- package.json          dependencies; "build": "ng build" is what Maven calls
 |-- proxy.conf.json       dev-mode proxy /api -> http://localhost:8080
 `-- src/
     |-- index.html        <base href="/"> + <app-root>
     |-- main.ts           bootstrapApplication(AppComponent, appConfig)
     |-- styles.css        a few global styles (toasts, sortable headers)
     `-- app/
         |-- app.config.ts     providers: router, HttpClient + XSRF + interceptor, app initializer
         |-- app.routes.ts     routes + guards + lazy loading
         |-- app.component.ts  navbar + <router-outlet> + toasts + confirm dialog
         |-- core/
         |   |-- models/user.model.ts           TypeScript interfaces mirroring the DTOs
         |   |-- services/auth.service.ts       current user (signals), login/logout
         |   |-- services/user.service.ts       /api/users calls
         |   |-- services/profile.service.ts    /api/profile calls
         |   |-- services/toast.service.ts      success/error messages
         |   |-- services/confirm-dialog.service.ts
         |   |-- guards/auth.guard.ts, admin.guard.ts, guest.guard.ts
         |   `-- interceptors/auth.interceptor.ts   401 -> login, 403 -> toast
         |-- shared/
         |   |-- navbar/, toast/, confirm-dialog/, field-errors/
         |   `-- validation.ts      validators mirroring server rules + applyServerErrors()
         `-- pages/
             |-- login/, profile/, change-password/, not-found/
             `-- users/user-list/, users/user-form/
```

`core` holds singletons used app-wide; `shared` holds reusable UI pieces; `pages` holds routed screens. Bootstrap 5 is used **only as CSS** (no Bootstrap JavaScript), to keep the UI tidy without a heavy component library.

## 6.2 Standalone components

Angular 19 components are **standalone** by default: there are no `NgModule`s. Each component lists exactly what its template uses in `imports`:

```typescript
@Component({
  selector: 'app-user-list',
  imports: [RouterLink, ReactiveFormsModule, DatePipe],
  templateUrl: './user-list.component.html'
})
export class UserListComponent implements OnInit {
  private readonly userService = inject(UserService);
  readonly query = signal<UserQuery>({ search: '', page: 0, size: 10, sort: 'username', direction: 'asc' });
  readonly result = signal<PageResponse<User> | null>(null);
  ...
}
```

* `inject(UserService)` is dependency injection, the same idea as Spring constructor injection.
* **Signals** (`signal`, `computed`) hold state. Reading `result()` in a template subscribes the template to it; calling `result.set(page)` re-renders what depends on it. Think of them as observable fields.
* Templates use the new **control flow**: `@if`, `@for (... track ...)`, `@empty` instead of `*ngIf`/`*ngFor`.

Compared with JSP: a JSP renders HTML **on the server** per request. An Angular component renders **in the browser** from JSON data, and re-renders only what changed.

## 6.3 Bootstrapping and the current user

```typescript
export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(
      withXsrfConfiguration({ cookieName: 'XSRF-TOKEN', headerName: 'X-XSRF-TOKEN' }),
      withInterceptors([authInterceptor])
    ),
    provideAppInitializer(() => firstValueFrom(inject(AuthService).loadCurrentUser()))
  ]
};
```

`provideAppInitializer` makes Angular wait for `GET /api/auth/me` **before** the first route is activated. This is what makes "refresh the page while logged in" work: the session cookie is still valid, `/me` returns the user, the guards see `isLoggedIn() === true`.

```typescript
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly user = signal<User | null>(null);

  readonly currentUser = this.user.asReadonly();
  readonly isLoggedIn = computed(() => this.user() !== null);
  readonly isAdmin = computed(() => this.user()?.role === 'ADMIN');

  loadCurrentUser(): Observable<User | null> {
    return this.http.get<User>('api/auth/me').pipe(
      tap(user => this.user.set(user)),
      catchError(() => {
        this.user.set(null);
        return of(null);
      })
    );
  }

  login(username: string, password: string): Observable<User> {
    return this.primeCsrfToken().pipe(
      switchMap(() => this.http.post<User>('api/auth/login', { username, password })),
      tap(user => this.user.set(user))
    );
  }

  logout(): Observable<void> {
    return this.http.post<void>('api/auth/logout', {}).pipe(
      tap({
        next: () => this.user.set(null),
        error: () => this.user.set(null)
      })
    );
  }
}
```

The frontend never stores a password or token. The only "auth state" in the browser is a copy of the user (for display and guards); the real authority is the server session. Note the `tap` in `logout`: the user is cleared *before* subscribers navigate to `/login`. (An earlier version used `finalize`, which runs *after* the subscriber's callback; the guest guard then still saw a logged-in user and bounced back - a real bug caught by the UI test.)

**Relative URLs.** All calls use `api/...` without a leading slash. The browser resolves them against `<base href>`, so they work at `/` and under a Tomcat context path, and Angular's XSRF interceptor recognises them as same-origin.

## 6.4 Routing, lazy loading and guards

```typescript
export const routes: Routes = [
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./pages/login/login.component').then(m => m.LoginComponent)
  },
  {
    path: '',
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: () => (inject(AuthService).isAdmin() ? 'users' : 'profile') },
      {
        path: 'users',
        canActivate: [adminGuard],
        children: [
          { path: '', loadComponent: () => import('./pages/users/user-list/user-list.component').then(m => m.UserListComponent) },
          { path: 'new', loadComponent: () => import('./pages/users/user-form/user-form.component').then(m => m.UserFormComponent) },
          { path: ':id/edit', loadComponent: () => import('./pages/users/user-form/user-form.component').then(m => m.UserFormComponent) }
        ]
      },
      { path: 'profile', loadComponent: () => import('./pages/profile/profile.component').then(m => m.ProfileComponent) },
      { path: 'profile/password', loadComponent: () => import('./pages/change-password/change-password.component').then(m => m.ChangePasswordComponent) }
    ]
  },
  { path: '**', loadComponent: () => import('./pages/not-found/not-found.component').then(m => m.NotFoundComponent) }
];
```

* `loadComponent` = **lazy loading**: each page is a separate `chunk-XXXX.js` downloaded on first visit (you saw them in the `ng build` output).
* `withComponentInputBinding()` passes the `:id` route parameter straight into `readonly id = input<string>()` of `UserFormComponent`.
* Guards are plain functions:

```typescript
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  if (auth.isLoggedIn()) {
    return true;
  }
  return inject(Router).createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};

export const adminGuard: CanActivateFn = () => {
  if (inject(AuthService).isAdmin()) {
    return true;
  }
  inject(ToastService).warning('That page is for administrators only.');
  return inject(Router).createUrlTree(['/profile']);
};
```

**Guards are UX, not security.** Anyone can open DevTools and change JavaScript. Real protection is on the server (`/api/**` authenticated, `@PreAuthorize`). Guards just avoid showing pages that would only produce 401/403 errors.

## 6.5 The HTTP interceptor

```typescript
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const auth = inject(AuthService);
  const toast = inject(ToastService);

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      const isAuthCall = req.url.startsWith('api/auth/');
      if (error.status === 401 && !isAuthCall) {
        auth.clearCurrentUser();
        toast.warning('Your session has expired. Please sign in again.');
        router.navigate(['/login'], { queryParams: { returnUrl: router.url } });
      } else if (error.status === 403) {
        toast.error(error.error?.message ?? 'You are not allowed to do that.');
      } else if (error.status === 0) {
        toast.error('Cannot reach the server. Is the backend running?');
      } else if (error.status >= 500) {
        toast.error('Server error. Check the backend log.');
      }
      return throwError(() => error);
    })
  );
};
```

An interceptor wraps **every** `HttpClient` call - the frontend equivalent of a servlet filter. It handles cross-cutting concerns once, then re-throws so the calling component can still react (e.g. show field errors for a 400). `api/auth/*` calls are excluded from the 401 redirect because a 401 from `/me` at startup or from a failed login is expected.

## 6.6 Reactive forms and validation

```typescript
readonly form = this.fb.group({
  username: ['', usernameValidators],
  email: ['', emailValidators],
  firstName: ['', nameValidators],
  lastName: ['', nameValidators],
  password: ['', [Validators.required, ...passwordValidators]],
  role: ['USER' as Role, Validators.required],
  active: [true]
});
```

```typescript
export const USERNAME_PATTERN = /^[a-zA-Z0-9._-]+$/;
export const PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*\d).+$/;

export const usernameValidators = [Validators.required, Validators.minLength(3), Validators.maxLength(50),
  Validators.pattern(USERNAME_PATTERN)];
export const emailValidators = [Validators.required, Validators.email, Validators.maxLength(100)];
export const nameValidators = [Validators.required, Validators.maxLength(50)];
export const passwordValidators = [Validators.minLength(8), Validators.maxLength(64), Validators.pattern(PASSWORD_PATTERN)];
```

The client rules **mirror** the server rules (`ValidationRules.java`) for fast feedback, but the server is authoritative. Some checks can only happen on the server (is the username taken?). Server errors are pushed back into the form:

```typescript
export function applyServerErrors(form: FormGroup, error: HttpErrorResponse): string {
  const body = error.error as ApiError | null;
  const fieldErrors = body?.fieldErrors ?? {};
  for (const field of Object.keys(fieldErrors)) {
    const control = form.get(field);
    if (control) {
      control.setErrors({ ...(control.errors ?? {}), server: fieldErrors[field] });
      control.markAsTouched();
    }
  }
  return body?.message ?? 'Request failed';
}
```

Because the server's `fieldErrors` keys are the DTO field names and the form controls use the same names, the message lands under the right input. When the user edits the field, Angular re-runs the validators and the `server` error disappears. `FieldErrorsComponent` turns error keys (`required`, `minlength`, `pattern`, `server`, ...) into readable messages. In edit mode the password validators drop `required` ("leave blank to keep"), and `ChangePasswordComponent` adds a group validator `matchFields('newPassword', 'confirmPassword')`.

## 6.7 How the SPA calls the API

```typescript
getUsers(query: UserQuery): Observable<PageResponse<User>> {
  let params = new HttpParams()
    .set('page', query.page)
    .set('size', query.size)
    .set('sort', `${query.sort},${query.direction}`);
  if (query.search.trim()) {
    params = params.set('search', query.search.trim());
  }
  return this.http.get<PageResponse<User>>(this.baseUrl, { params });
}
```

`HttpClient` returns a cold `Observable`: nothing is sent until someone subscribes. The browser attaches `JSESSIONID` automatically (same origin), and for `POST/PUT/PATCH/DELETE` Angular adds `X-XSRF-TOKEN`. There is no auth code in the services at all. The user list search uses `valueChanges.pipe(debounceTime(300), distinctUntilChanged())` so typing "alice" sends one request, not five.

The confirm dialog is a small service returning a `Promise<boolean>`:

```typescript
async deleteUser(user: User): Promise<void> {
  const confirmed = await this.confirmDialog.confirm(
    'Delete user', `Delete ${user.username} (${user.email})? This cannot be undone.`, 'Delete');
  if (!confirmed) {
    return;
  }
  this.userService.deleteUser(user.id).subscribe({ ... });
}
```

# 7. Request Flows

## 7.1 Login

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser (Angular)
    participant F as Security filters
    participant C as AuthController
    participant AM as AuthenticationManager
    participant DB as H2
    B->>F: GET /api/auth/csrf
    F-->>B: 204 + Set-Cookie XSRF-TOKEN=abc
    B->>F: POST /api/auth/login {username,password} + header X-XSRF-TOKEN abc
    F->>F: CsrfFilter compares header with cookie - OK
    F->>C: login(request)
    C->>AM: authenticate(username, password)
    AM->>DB: select from app_users where username = ?
    DB-->>AM: row with BCrypt hash, active flag
    AM->>AM: BCrypt matches + enabled check
    AM-->>C: Authentication (ROLE_ADMIN)
    C->>C: request.changeSessionId()
    C->>C: save SecurityContext in HttpSession
    C-->>B: 200 UserResponse + Set-Cookie JSESSIONID=new id
    B->>B: AuthService.user.set(user), navigate to /users
```

## 7.2 List users (admin)

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant F as Security filters
    participant UC as UserController
    participant US as UserService
    participant R as UserRepository
    B->>F: GET /api/users?page=0&size=10&sort=username,asc (cookie JSESSIONID)
    F->>F: load SecurityContext from session, /api/** authenticated - OK
    F->>UC: getUsers(search, pageable)
    UC->>UC: @PreAuthorize hasRole ADMIN - OK
    UC->>US: getUsers(search, pageable)
    US->>R: findAll(pageable) or search(term, pageable)
    R-->>US: Page of User (select with offset/limit + count)
    US-->>UC: PageResponse of UserResponse (no passwords)
    UC-->>B: 200 JSON
    B->>B: result.set(page), table re-renders
```

If `alice` makes the same call, step 5 fails: `AccessDeniedException` -> `GlobalExceptionHandler` -> `403` JSON -> the interceptor shows a red toast.

## 7.3 Create user (with CSRF)

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant X as Angular HttpXsrfInterceptor
    participant F as CsrfFilter
    participant UC as UserController
    participant US as UserService
    B->>X: http.post('api/users', body)
    X->>X: read cookie XSRF-TOKEN, add header X-XSRF-TOKEN
    X->>F: POST /api/users + cookies + header
    alt header missing or wrong
        F-->>B: 403 Invalid or missing CSRF token
    else token valid
        F->>UC: createUser(@Valid body)
        alt validation fails
            UC-->>B: 400 with fieldErrors
        else valid
            UC->>US: createUser(request)
            alt username or email exists
                US-->>B: 409 with fieldErrors
            else new
                US->>US: BCrypt encode, save
                UC-->>B: 201 Created + Location /api/users/27
            end
        end
    end
```

## 7.4 Refresh on a deep link (SPA fallback)

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant D as DispatcherServlet
    participant RH as Resource handler + SpaFallbackResolver
    participant A as Angular
    B->>D: GET /users/5/edit (F5)
    D->>D: no @RequestMapping matches
    D->>RH: resolve users/5/edit in classpath:/static/
    RH->>RH: file does not exist, not api/, no dot in last segment
    RH-->>B: 200 index.html (base href rewritten to context path)
    B->>D: GET /main-HASH.js, /styles-HASH.css
    D-->>B: real files
    A->>D: GET /api/auth/me (app initializer)
    D-->>A: 200 user (session still valid)
    A->>A: router activates /users/:id/edit, guards pass
    A->>D: GET /api/users/5
    D-->>A: 200 user 5 - form is filled
```

## 7.5 Session timeout -> 401 -> login

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant I as authInterceptor
    participant S as Server
    Note over S: session idle longer than server.servlet.session.timeout (30m)
    B->>I: http.get('api/users')
    I->>S: GET /api/users (old JSESSIONID)
    S->>S: session not found - anonymous
    S-->>I: 401 Authentication required (JsonAuthenticationEntryPoint)
    I->>I: auth.clearCurrentUser(), toast warning
    I->>B: router.navigate /login?returnUrl=/users
    B->>S: login again
    B->>B: navigateByUrl(returnUrl)
```

To try it without waiting 30 minutes, start with `--server.servlet.session.timeout=1m`, or delete the `JSESSIONID` cookie in DevTools (Application -> Cookies) and click something.

# 8. API Reference

All endpoints are under `/api`, consume and produce `application/json`. Mutating requests need the `X-XSRF-TOKEN` header. Errors use the `ApiError` shape (4.7).

| Method | Path | Role | Request body | Success | Typical errors |
|--------|------|------|--------------|---------|----------------|
| GET | `/api/auth/csrf` | public | - | 204, sets `XSRF-TOKEN` cookie | - |
| POST | `/api/auth/login` | public | `{username, password}` | 200 `UserResponse`, sets `JSESSIONID` | 400 blank fields, 401 bad credentials / deactivated, 403 CSRF |
| GET | `/api/auth/me` | logged in | - | 200 `UserResponse` | 401 |
| POST | `/api/auth/logout` | any | - | 204, session invalidated | 403 CSRF |
| GET | `/api/users?search=&page=&size=&sort=` | ADMIN | - | 200 `PageResponse<UserResponse>` | 400 bad sort, 401, 403 |
| GET | `/api/users/{id}` | ADMIN | - | 200 `UserResponse` | 404 |
| POST | `/api/users` | ADMIN | `{username, email, firstName, lastName, password, role, active?}` | 201 + `Location` | 400 validation, 409 duplicate |
| PUT | `/api/users/{id}` | ADMIN | `{email, firstName, lastName, role, active, newPassword?}` | 200 | 400, 404, 409 duplicate email / self deactivate / self role change |
| PATCH | `/api/users/{id}/status` | ADMIN | `{active}` | 200 | 404, 409 self deactivate |
| DELETE | `/api/users/{id}` | ADMIN | - | 204 | 404, 409 self delete |
| GET | `/api/profile` | logged in | - | 200 `UserResponse` | 401 |
| PUT | `/api/profile` | logged in | `{email, firstName, lastName}` | 200 | 400, 409 duplicate email |
| PUT | `/api/profile/password` | logged in | `{currentPassword, newPassword}` | 204 | 400 wrong current password / weak new password |

Paging parameters: `page` is zero-based (default 0), `size` default 10 (max 100), `sort=property,asc|desc` (default `username,asc`). Sortable properties: `username`, `email`, `firstName`, `lastName`, `role`, `active`, `createdAt`, `updatedAt`, `id`.

## 8.1 curl walkthrough (bash / Git Bash)

curl does not run JavaScript, so you do by hand what Angular does automatically: keep cookies in a **cookie jar** and copy the `XSRF-TOKEN` cookie into the `X-XSRF-TOKEN` header.

```bash
BASE=http://localhost:8080
JAR=cookies.txt

# 1. get a CSRF cookie
curl -s -c $JAR $BASE/api/auth/csrf
XSRF=$(awk '$6=="XSRF-TOKEN"{print $7}' $JAR)

# 2. log in (cookie jar is read with -b and updated with -c)
curl -s -b $JAR -c $JAR -H "Content-Type: application/json" -H "X-XSRF-TOKEN: $XSRF" \
     -d '{"username":"admin","password":"admin123"}' $BASE/api/auth/login

# 3. read: GET needs only the session cookie
curl -s -b $JAR "$BASE/api/users?page=0&size=5&sort=email,desc&search=a"

# 4. create a user: needs cookie AND header
curl -s -i -b $JAR -H "Content-Type: application/json" -H "X-XSRF-TOKEN: $XSRF" \
     -d '{"username":"carol","email":"carol@example.com","firstName":"Carol","lastName":"Danvers","password":"secret123","role":"USER"}' \
     $BASE/api/users

# 5. the same without the header -> 403 Invalid or missing CSRF token
curl -s -i -b $JAR -H "Content-Type: application/json" \
     -d '{"username":"x1","email":"x1@example.com","firstName":"X","lastName":"Y","password":"secret123","role":"USER"}' \
     $BASE/api/users

# 6. deactivate user 3 (bob)
curl -s -b $JAR -X PATCH -H "Content-Type: application/json" -H "X-XSRF-TOKEN: $XSRF" \
     -d '{"active":false}' $BASE/api/users/3/status

# 7. delete user 4
curl -s -i -b $JAR -X DELETE -H "X-XSRF-TOKEN: $XSRF" $BASE/api/users/4

# 8. log out
curl -s -i -b $JAR -c $JAR -X POST -H "X-XSRF-TOKEN: $XSRF" $BASE/api/auth/logout
```

The cookie jar is a Netscape-format text file: column 6 is the cookie name, column 7 the value - that is what the `awk` line extracts. The same steps in **PowerShell 5.1** (use `curl.exe`, because `curl` is an alias for `Invoke-WebRequest` there):

```powershell
$BASE = "http://localhost:8080"
curl.exe -s -c cookies.txt "$BASE/api/auth/csrf"
$XSRF = (Select-String -Path cookies.txt -Pattern "XSRF-TOKEN").Line.Split("`t")[6]
'{"username":"admin","password":"admin123"}' | Out-File -Encoding ascii login.json
curl.exe -s -b cookies.txt -c cookies.txt -H "Content-Type: application/json" -H "X-XSRF-TOKEN: $XSRF" `
         --data "@login.json" "$BASE/api/auth/login"
curl.exe -s -b cookies.txt "$BASE/api/users?size=5"
```

(Writing JSON to a file and using `--data @file` avoids PowerShell's quote-escaping rules for native programs.)

A ready-made script runs 17 of these checks and prints PASS/FAIL: `bash scripts/smoke-test.sh` (Git Bash on Windows).

# 9. Test Scenarios

Start the app (`java -jar target/user-management.war`), open http://localhost:8080 and work through the table. "UI" means the browser; "API" means curl (chapter 8).

| ID | Goal | Steps | Expected |
|----|------|-------|----------|
| T01 | Login OK | UI: log in as admin/admin123 | Redirect to /users, navbar shows "System Administrator (admin) ADMIN" |
| T02 | Login fails | UI: admin / wrong | Red "Invalid username or password"; API returns 401 JSON |
| T03 | Empty login form | UI: press Sign in with empty fields | "Username is required", "Password is required"; no request sent |
| T04 | USER UI restrictions | UI: log in as alice | No "Users" link; landing page is My Profile |
| T05 | USER blocked by guard | UI as alice: type /users in address bar | Redirect to /profile + warning toast |
| T06 | USER blocked by API | API as alice: `GET /api/users` | 403 JSON |
| T07 | Anonymous API call | API without cookies: `GET /api/users` | 401 JSON `Authentication required` (no HTML, no redirect) |
| T08 | List, page, sort | UI as admin: click Email header twice, change rows per page to 5, click page 3 | Order flips, arrow shows direction, "Page 3 of N" |
| T09 | Search | UI: type `rah` | Only Rahul Verma remains (after ~300 ms) |
| T10 | Create user | UI: + New user, fill valid data (password `secret123`) | Green toast "User ... created", user in list |
| T11 | Client validation | UI: New user, username `x`, email `bad`, password `abc` | Messages under fields; submit does nothing |
| T12 | Server validation | API: POST invalid JSON (8.1 step 4 with `"email":"bad"`) | 400 with `fieldErrors.email` |
| T13 | Duplicate username | UI: create with username `alice` | 409; "Username 'alice' is already taken" under the field |
| T14 | Duplicate email | UI: edit bob, set email `alice@example.com` | 409; message under Email |
| T15 | Edit user | UI: edit alice's last name | Toast "updated"; list shows new name; `updatedAt` changes |
| T16 | Reset password by admin | UI: edit bob, New password `newpass12`; log in as bob with it | Login succeeds |
| T17 | Delete with confirm | UI: Delete a sample user, Cancel, then Delete + confirm | Cancel keeps the user; confirm removes it, toast |
| T18 | Admin self-delete blocked | UI: Delete on your own row (badge "you") + confirm | Red toast "You cannot delete your own account" (409) |
| T19 | Admin self-deactivate blocked | UI: Deactivate on own row | Red toast "You cannot deactivate your own account" |
| T20 | Deactivated user cannot log in | UI as admin: Deactivate bob; log out; log in as bob/bob123 | "Account is deactivated" (401); reactivate to restore |
| T21 | Profile edit | UI as alice: My Profile, change first name | Toast, navbar name updates |
| T22 | Change password - wrong current | UI: Change Password with wrong current | "Server: Current password is incorrect" under the field (400) |
| T23 | Change password - mismatch | UI: new and confirm differ | "Passwords do not match", no request |
| T24 | Change password - success | UI: correct current, new `alice1234` twice; log out; log in with new | Works; old password fails |
| T25 | CSRF missing | API: 8.1 step 5 | 403 `Invalid or missing CSRF token` |
| T26 | Deep-link refresh | UI: open /users/2/edit, press F5 | Same form reloads with data (SPA fallback); `curl -i $BASE/users/2/edit` returns index.html |
| T27 | Missing static file | API: `curl -i $BASE/nope.js` | 404 JSON, not index.html |
| T28 | Unknown route in SPA | UI: /something | Angular 404 page |
| T29 | Session loss | UI: delete JSESSIONID cookie in DevTools, click Users page 2 | Toast "session has expired", redirect to /login?returnUrl=... ; after login you return |
| T30 | Logout | UI: Logout; then browser Back button | Login page; protected pages redirect to /login |
| T31 | Persistence | Create a user, stop the app (Ctrl+C), start again | User still there; log says "skipping seed" |
| T32 | H2 console | Open /h2-console, JDBC URL `jdbc:h2:file:./data/usermgmt`, user `sa`, empty password; run `SELECT username, role, active FROM app_users` | Rows match the UI; `PASSWORD_HASH` shows `$2a$10$...` |
| T33 | Dev mode | Run backend with `-DskipFrontend spring-boot:run`, `ng serve`, open :4200, log in | Works; Network tab shows calls to :4200/api proxied |
| T34 | Context path | `java -jar target/user-management.war --server.servlet.context-path=/user-management` (in Git Bash prefix `MSYS_NO_PATHCONV=1`), open http://localhost:8080/user-management/ | App works; API calls go to /user-management/api/... |
| T35 | Automated tests | `mvnw -DskipFrontend test` | 12 tests, 0 failures |

# 10. Troubleshooting

| Symptom | Cause | Fix |
|---------|-------|-----|
| `Web server failed to start. Port 8080 was already in use.` | Another app (or a previous run) holds 8080 | Windows: `netstat -ano | findstr :8080` then `taskkill /PID <pid> /F`. Or run on another port: `--server.port=9090` |
| `ng serve` says port 4200 is in use | Old dev server still running | Same as above for 4200, or `ng serve --port 4300` |
| `UnsupportedClassVersionError ... class file version 61.0` or `invalid target release: 17` | Maven or `java` is running on JDK 8 | Set `JAVA_HOME` to JDK 17 in *this* terminal (see README) and check `java -version` / `mvnw -v` |
| `release version 17 not supported` | Same as above | Same as above |
| `Cannot run program "npm"` during Maven build | npm not on PATH, or wrong profile | `npm -v` must work in the same terminal; on Windows the `windows` profile switches to `npm.cmd` automatically |
| `npm ERR! code ECONNRESET / ETIMEDOUT` | No internet / proxy | `npm config set proxy http://host:port`; or build with `-DskipFrontend` if `frontend/dist` is already up to date |
| `npm ERR! ERESOLVE` | Dependency conflict after editing package.json | `cd frontend`, delete `node_modules` and run `npm install` |
| Browser shows the old UI after a rebuild | Stale build or browser cache | Hashed file names prevent most caching; do a hard refresh (Ctrl+F5). Make sure you did **not** build with `-DskipFrontend` after changing Angular code. `mvnw clean package` always copies the current `frontend/dist` |
| Blank page, console shows 404 for `main-XXX.js` | WAR built without frontend, or wrong base href | Rebuild without `-DskipFrontend`; check `target/classes/static/index.html` exists |
| `Database may be already in use: ... usermgmt.mv.db` | A second app instance or an external SQL tool has the H2 file open | Stop the other process. To share the file with a tool while the app runs, use `jdbc:h2:file:./data/usermgmt;AUTO_SERVER=TRUE` in both |
| Data "disappeared" | The app was started from a different working directory, so `./data` points elsewhere | Always start from the project folder, or use an absolute path in `spring.datasource.url` |
| Want a clean database | - | Stop the app, delete the `data` folder, start again (seed runs) |
| `403 Invalid or missing CSRF token` from curl | Header missing, or token from an old cookie jar | Re-run the `GET /api/auth/csrf` step and re-read `XSRF` from the jar |
| `401` right after login with curl | Cookie jar not passed with `-b` or not updated with `-c` | Use both `-b $JAR -c $JAR` on the login call |
| `ContextPath must start with '/'` when passing `--server.servlet.context-path=/user-management` in Git Bash | Git Bash (MSYS) converts arguments that look like Unix paths into Windows paths (`C:/Program Files/Git/user-management`) | Prefix the command: `MSYS_NO_PATHCONV=1 java -jar ...`, or run it from PowerShell |
| Build warning "4 rules skipped due to selector errors" | Harmless warning from Angular's CSS optimizer about Bootstrap selectors | Ignore |

# 11. Exercises

Each exercise touches several layers on purpose. Suggested order: 1, 2, 4, 3, 5.

1. **Add a `department` field end-to-end.**
   Entity column -> `CreateUserRequest`/`UpdateUserRequest` (+ `@Size(max = 50)`) -> `UserResponse` -> `UserMapper` -> TypeScript `User` interface -> form control + input in `user-form.component.html` -> a table column -> include it in the repository `search` query -> extend a MockMvc test. Note how `ddl-auto=update` adds the column to your existing H2 file.
2. **Switch errors to RFC 9457 `ProblemDetail`.** Return `ProblemDetail` from the exception handler, set `fieldErrors` with `setProperty`, update the two security handlers, and update `applyServerErrors` in Angular.
3. **Audit log.** Create an `AuditEvent` entity (`who`, `action`, `targetUserId`, `timestamp`, `details`) and record create/update/delete/status changes in the service (same transaction). Add `GET /api/audit` (ADMIN, paged) and a page in Angular. Bonus: use `@EnableJpaAuditing` with `@CreatedBy` fed by an `AuditorAware` reading `SecurityContextHolder`.
4. **Kick out deactivated users immediately.** Today a user deactivated while logged in keeps their session until it expires. Options: check `active` in a `OncePerRequestFilter`, or use Spring Session / `SessionRegistry` to expire their sessions on deactivation.
5. **Switch to JWT.** Replace the session with a signed JWT (`spring-boot-starter-oauth2-resource-server`), `SessionCreationPolicy.STATELESS`, return the token from `/login`, store it in memory in Angular and add an `Authorization: Bearer` interceptor. Then think about why CSRF can now be disabled and what you lose (server-side logout, easy revocation). Compare with the session approach in this guide.
6. **H2 -> SQL Server.** Add `com.microsoft.sqlserver:mssql-jdbc`, create a Spring profile `application-sqlserver.properties` with `spring.datasource.url=jdbc:sqlserver://localhost:1433;databaseName=usermgmt;encrypt=false`, run with `--spring.profiles.active=sqlserver`. Replace `ddl-auto=update` with Flyway migrations (`src/main/resources/db/migration/V1__create_users.sql`). In a WebSphere/Tomcat deployment you could instead use a JNDI datasource: `spring.datasource.jndi-name=java:comp/env/jdbc/usermgmt`.
7. **frontend-maven-plugin.** Replace exec-maven-plugin with `com.github.eirslett:frontend-maven-plugin` (goals `install-node-and-npm`, `npm`), and compare build time and what happens on a machine without Node.
8. **Angular unit test.** Write a Jasmine test for `authGuard` using `TestBed.runInInjectionContext` and a fake `AuthService`.

# Appendix A - Legacy to Modern Cheat Sheet

| You know (Servlet/JSP/EJB/WebSphere) | In this project |
|--------------------------------------|-----------------|
| `web.xml` servlet + filter mappings | Auto-configuration + `@RestController` + `SecurityFilterChain` bean |
| WAR deployed to WebSphere | Executable WAR with embedded Tomcat (or WAR in Tomcat 10.1) |
| JSP page rendered per request | Angular component rendered in the browser from JSON |
| Front Controller + Handler `.properties` | `DispatcherServlet` + `@RequestMapping` |
| `request.getParameter` + manual checks | `@RequestBody` DTO + `@Valid` |
| `session.setAttribute("user", ...)` | `SecurityContext` stored in `HttpSession` by Spring Security |
| Custom `CSRFFilter` + hidden form field | `CsrfFilter` + `XSRF-TOKEN` cookie + `X-XSRF-TOKEN` header |
| Stateless session bean + JTA CMT | `@Service` + `@Transactional` |
| DAO + `PreparedStatement` + `ResultSet` | `JpaRepository` + derived queries + `@Query` |
| `.hbm.xml` mappings | JPA annotations on the entity |
| JNDI lookup / `ResourceLocator` | Constructor injection |
| `log4j2.xml` + `LogManager.getLogger` | Logback via SLF4J (`LoggerFactory.getLogger`), configured in `application.properties` |
| Ant build (`tfs-build.xml`) | Maven wrapper (`mvnw`) + `pom.xml`, including the npm build |
| Dated SQL release scripts | `ddl-auto` for learning; Flyway/Liquibase for real projects |
