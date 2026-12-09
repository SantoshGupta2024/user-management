package com.learning.usermanagement.repository;

import com.learning.usermanagement.entity.User;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;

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
