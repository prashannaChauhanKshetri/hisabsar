# UML class diagram (backend, built)

## What it shows
The Django models in `backend/apps` and the classes around them: managers, services (writes),
selectors (reads) and permissions. Inheritance arrows show the base classes every table gets.

## Why it matters
- Every table inherits `BaseModel` (UUIDv7 key, timestamps, `created_by`).
- Every per-shop table inherits `TenantModel`: it gets a `tenant` and a manager that refuses
  unscoped queries.
- Business rules live in services and selectors, never in views (plan §5, §11). The views only
  translate HTTP.

```mermaid
classDiagram
    direction TB

    class BaseModel {
        <<abstract>>
        +UUID id  «UUIDv7»
        +datetime created_at
        +datetime updated_at
        +User created_by
    }
    class TenantModel {
        <<abstract>>
        +Tenant tenant
        +TenantScopedManager objects
    }
    class TenantScopedManager {
        +for_tenant(tenant) QuerySet
        +all_tenants() QuerySet
    }
    class Tenant {
        +slug
        +name
        +status
        +settings
    }
    class Outlet {
        +name
        +is_default
    }
    class Register {
        +code  «R1»
        +name
        +is_active
    }
    class User {
        +email
        +full_name
        +is_active
        +is_platform_admin
        +set_password()
        +check_password()
    }
    class Role {
        +name
        +permissions : list~str~
        +is_system
        +clean()
    }
    class Membership {
        +User user
        +Role role
        +is_active
    }
    class AuditLog {
        +User actor
        +action
        +data
        +ip
    }

    BaseModel <|-- Tenant
    BaseModel <|-- User
    BaseModel <|-- TenantModel
    TenantModel <|-- Outlet
    TenantModel <|-- Register
    TenantModel <|-- Role
    TenantModel <|-- Membership
    TenantModel <|-- AuditLog
    TenantModel ..> TenantScopedManager : uses

    Tenant "1" --> "*" Outlet
    Outlet "1" --> "*" Register
    User "1" --> "*" Membership
    Role "1" --> "*" Membership
    Tenant "1" --> "*" Membership

    class AccountsServices {
        <<module services.py>>
        +log_in(request, tenant, email, password) Membership
        +log_out(request, tenant)
    }
    class AccountsSelectors {
        <<module selectors.py>>
        +active_membership(user, tenant) Membership
    }
    class AuditServices {
        <<module audit/services.py>>
        +record(tenant, actor, action, request) AuditLog
    }
    class HasPerm {
        <<DRF permission>>
        +has_permission(request, view) bool
    }
    class IsMember {
        <<DRF permission>>
        +has_permission(request, view) bool
    }
    class TenantMiddleware {
        +__call__(request) Response
    }

    AccountsServices ..> AccountsSelectors
    AccountsServices ..> AuditServices
    HasPerm ..> AccountsSelectors
    IsMember ..> AccountsSelectors
    TenantMiddleware ..> Tenant : resolves from Host
```
