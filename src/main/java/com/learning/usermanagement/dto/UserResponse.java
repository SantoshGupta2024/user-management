package com.learning.usermanagement.dto;

import com.learning.usermanagement.entity.Role;

import java.time.Instant;

public record UserResponse(
        Long id,
        String username,
        String email,
        String firstName,
        String lastName,
        Role role,
        boolean active,
        Instant createdAt,
        Instant updatedAt) {
}
