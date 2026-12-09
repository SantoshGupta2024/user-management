package com.learning.usermanagement.service;

import com.learning.usermanagement.dto.CreateUserRequest;
import com.learning.usermanagement.dto.UserResponse;
import com.learning.usermanagement.entity.Role;
import com.learning.usermanagement.entity.User;
import com.learning.usermanagement.exception.BusinessRuleException;
import com.learning.usermanagement.exception.DuplicateResourceException;
import com.learning.usermanagement.mapper.UserMapper;
import com.learning.usermanagement.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class UserServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private PasswordEncoder passwordEncoder;

    private UserService userService;

    @BeforeEach
    void setUp() {
        userService = new UserService(userRepository, new UserMapper(), passwordEncoder);
    }

    @Test
    void createUserHashesPasswordAndNeverReturnsIt() {
        CreateUserRequest request = new CreateUserRequest("carol", "carol@example.com", "Carol", "Danvers",
                "secret123", Role.USER, true);
        when(userRepository.existsByUsernameIgnoreCase("carol")).thenReturn(false);
        when(userRepository.existsByEmailIgnoreCase("carol@example.com")).thenReturn(false);
        when(passwordEncoder.encode("secret123")).thenReturn("HASHED");
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));

        UserResponse response = userService.createUser(request);

        ArgumentCaptor<User> saved = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(saved.capture());
        assertThat(saved.getValue().getPassword()).isEqualTo("HASHED");
        assertThat(response.username()).isEqualTo("carol");
        assertThat(response.role()).isEqualTo(Role.USER);
    }

    @Test
    void createUserRejectsDuplicateUsername() {
        CreateUserRequest request = new CreateUserRequest("alice", "new@example.com", "A", "B",
                "secret123", Role.USER, true);
        when(userRepository.existsByUsernameIgnoreCase("alice")).thenReturn(true);

        assertThatThrownBy(() -> userService.createUser(request))
                .isInstanceOf(DuplicateResourceException.class)
                .hasMessageContaining("already taken");
        verify(userRepository, never()).save(any());
    }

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

    @Test
    void adminCannotDeactivateThemselves() {
        User admin = new User();
        admin.setId(1L);
        admin.setUsername("admin");
        admin.setActive(true);
        when(userRepository.findById(1L)).thenReturn(Optional.of(admin));

        assertThatThrownBy(() -> userService.updateStatus(1L, false, "admin"))
                .isInstanceOf(BusinessRuleException.class);
        assertThat(admin.isActive()).isTrue();
    }
}
