package com.learning.usermanagement.dto;

public final class ValidationRules {

    public static final String USERNAME_PATTERN = "^[a-zA-Z0-9._-]+$";
    public static final String USERNAME_MESSAGE = "may contain only letters, digits, dot, underscore and hyphen";
    public static final String PASSWORD_PATTERN = "^(?=.*[A-Za-z])(?=.*\\d).+$";
    public static final String PASSWORD_MESSAGE = "must contain at least one letter and one digit";

    private ValidationRules() {
    }
}
