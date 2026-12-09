package com.learning.usermanagement.service;

import com.learning.usermanagement.dto.CreateUserRequest;
import com.learning.usermanagement.dto.PageResponse;
import com.learning.usermanagement.dto.UpdateUserRequest;
import com.learning.usermanagement.dto.UserResponse;
import com.learning.usermanagement.entity.User;
import com.learning.usermanagement.exception.BusinessRuleException;
import com.learning.usermanagement.exception.DuplicateResourceException;
import com.learning.usermanagement.exception.ResourceNotFoundException;
import com.learning.usermanagement.mapper.UserMapper;
import com.learning.usermanagement.repository.UserRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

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

    public UserResponse getUser(Long id) {
        return userMapper.toResponse(findUser(id));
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
    public UserResponse updateStatus(Long id, boolean active, String currentUsername) {
        User user = findUser(id);
        if (!active && user.getUsername().equals(currentUsername)) {
            throw new BusinessRuleException("You cannot deactivate your own account");
        }
        user.setActive(active);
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
