package com.learning.usermanagement.config;

import com.learning.usermanagement.entity.Role;
import com.learning.usermanagement.entity.User;
import com.learning.usermanagement.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;

@Component
public class DataSeeder implements CommandLineRunner {

    private static final Logger LOGGER = LoggerFactory.getLogger(DataSeeder.class);

    private static final String[][] SAMPLE_PEOPLE = {
            {"Charlie", "Brown"}, {"Diana", "Prince"}, {"Ethan", "Hunt"}, {"Fiona", "Gallagher"},
            {"George", "Miller"}, {"Hannah", "Baker"}, {"Ian", "Wright"}, {"Julia", "Roberts"},
            {"Kevin", "Hart"}, {"Laura", "Palmer"}, {"Mike", "Ross"}, {"Nina", "Simone"},
            {"Oscar", "Wilde"}, {"Priya", "Sharma"}, {"Quinn", "Fabray"}, {"Rahul", "Verma"},
            {"Sara", "Lance"}, {"Tom", "Hanks"}, {"Uma", "Thurman"}, {"Victor", "Stone"},
            {"Wendy", "Darling"}, {"Xavier", "Woods"}
    };

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    public DataSeeder(UserRepository userRepository, PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
    }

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
        for (int i = 0; i < SAMPLE_PEOPLE.length; i++) {
            String first = SAMPLE_PEOPLE[i][0];
            String last = SAMPLE_PEOPLE[i][1];
            User user = buildUser(first.toLowerCase() + "." + last.toLowerCase(), first, last, Role.USER);
            user.setPassword(samplePasswordHash);
            user.setActive(i % 7 != 6);
            users.add(user);
        }
        userRepository.saveAll(users);
        LOGGER.info("Seeded {} users (admin/admin123, alice/alice123, bob/bob123, others/password1)", users.size());
    }

    private User newUser(String username, String firstName, String lastName, String rawPassword, Role role) {
        User user = buildUser(username, firstName, lastName, role);
        user.setPassword(passwordEncoder.encode(rawPassword));
        return user;
    }

    private User buildUser(String username, String firstName, String lastName, Role role) {
        User user = new User();
        user.setUsername(username);
        user.setFirstName(firstName);
        user.setLastName(lastName);
        user.setEmail(username + "@example.com");
        user.setRole(role);
        user.setActive(true);
        return user;
    }
}
