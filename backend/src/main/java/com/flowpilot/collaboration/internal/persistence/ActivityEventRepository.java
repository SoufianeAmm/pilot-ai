package com.flowpilot.collaboration.internal.persistence;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import com.flowpilot.collaboration.internal.domain.ActivityEvent;

/**
 * Activity feed data access. Every lookup is org-scoped; the service passes the verified
 * {@code ProjectScope}. The feed is newest-first with an optional {@code before} timestamp cursor
 * for "load older".
 */
public interface ActivityEventRepository extends JpaRepository<ActivityEvent, UUID> {

    List<ActivityEvent> findByProjectIdAndOrgIdOrderByCreatedAtDesc(UUID projectId, UUID orgId, Pageable pageable);

    List<ActivityEvent> findByProjectIdAndOrgIdAndCreatedAtBeforeOrderByCreatedAtDesc(UUID projectId, UUID orgId,
            Instant before, Pageable pageable);
}
