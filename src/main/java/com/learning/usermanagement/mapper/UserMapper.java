package com.learning.usermanagement.mapper;

import com.learning.usermanagement.dto.CreateUserRequest;
import com.learning.usermanagement.dto.PageResponse;
import com.learning.usermanagement.dto.UpdateProfileRequest;
import com.learning.usermanagement.dto.UpdateUserRequest;
import com.learning.usermanagement.dto.UserResponse;
import com.learning.usermanagement.entity.User;
import org.springframework.data.domain.Page;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

@Component
public class UserMapper {

    public UserResponse toResponse(User user) {
        return new UserResponse(
                user.getId(),
                user.getUsername(),
                user.getEmail(),
                user.getFirstName(),
                user.getLastName(),
                user.getRole(),
                user.isActive(),
                user.getCreatedAt(),
                user.getUpdatedAt());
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

    public void updateEntity(User user, UpdateUserRequest request) {
        user.setEmail(request.email().trim());
        user.setFirstName(request.firstName().trim());
        user.setLastName(request.lastName().trim());
        user.setRole(request.role());
        user.setActive(request.active());
    }

    public void updateEntity(User user, UpdateProfileRequest request) {
        user.setEmail(request.email().trim());
        user.setFirstName(request.firstName().trim());
        user.setLastName(request.lastName().trim());
    }

    public PageResponse<UserResponse> toPageResponse(Page<User> page) {
        List<UserResponse> content = new ArrayList<>();
        for (User user : page.getContent()) {
            content.add(toResponse(user));
        }
        return new PageResponse<>(
                content,
                page.getNumber(),
                page.getSize(),
                page.getTotalElements(),
                page.getTotalPages(),
                page.isFirst(),
                page.isLast());
    }
}
