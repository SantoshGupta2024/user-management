package com.learning.usermanagement.service;

import com.learning.usermanagement.dto.ChangePasswordRequest;
import com.learning.usermanagement.dto.UpdateProfileRequest;
import com.learning.usermanagement.dto.UserResponse;
import com.learning.usermanagement.entity.User;
import com.learning.usermanagement.exception.DuplicateResourceException;
import com.learning.usermanagement.exception.InvalidPasswordException;
import com.learning.usermanagement.exception.ResourceNotFoundException;
import com.learning.usermanagement.mapper.UserMapper;
import com.learning.usermanagement.repository.UserRepository;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class ProfileService {

    private final UserRepository userRepository;
    private final UserMapper userMapper;
    private final PasswordEncoder passwordEncoder;

    public ProfileService(UserRepository userRepository, UserMapper userMapper, PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.userMapper = userMapper;
        this.passwordEncoder = passwordEncoder;
    }

    public UserResponse getProfile(String username) {
        return userMapper.toResponse(findByUsername(username));
    }

    @Transactional
    public UserResponse updateProfile(String username, UpdateProfileRequest request) {
        User user = findByUsername(username);
        if (userRepository.existsByEmailIgnoreCaseAndIdNot(request.email().trim(), user.getId())) {
            throw new DuplicateResourceException("email", "Email '" + request.email() + "' is already registered");
        }
        userMapper.updateEntity(user, request);
        return userMapper.toResponse(userRepository.saveAndFlush(user));
    }

    @Transactional
    public void changePassword(String username, ChangePasswordRequest request) {
        User user = findByUsername(username);
        if (!passwordEncoder.matches(request.currentPassword(), user.getPassword())) {
            throw new InvalidPasswordException("Current password is incorrect");
        }
        user.setPassword(passwordEncoder.encode(request.newPassword()));
    }

    private User findByUsername(String username) {
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new ResourceNotFoundException("User '" + username + "' not found"));
    }
}
