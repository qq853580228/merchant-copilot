# Project Structure Documentation

## Backend Structure (Spring Boot)

```
backend/
├── .dockerignore
├── .mvn/
├── data/
├── Dockerfile
├── mvnw
├── mvnw.cmd
├── pom.xml
├── sql/
│   └── init.sql
└── src/
    └── main/
        └── java/
            └── com/
                └── merchantcopilot/
                    ├── MerchantCopilotApplication.java
                    ├── ai/
                    │   ├── ChatModelClient.java
                    │   ├── DemoChatModelClient.java
                    │   ├── ModelChunk.java
                    │   ├── ModelImage.java
                    │   ├── ModelMessage.java
                    │   └── OpenAiChatModelClient.java
                    ├── config/
                    │   ├── AiProperties.java
                    │   ├── AuthProperties.java
                    │   ├── CorsProperties.java
                    │   └── SecurityConfig.java
                    ├── controller/
                    │   ├── AiController.java
                    │   ├── AnalyticsController.java
                    │   ├── ApiExceptionHandler.java
                    │   ├── AuthController.java
                    │   ├── ConversationController.java
                    │   ├── FileUploadController.java
                    │   └── ShareController.java
                    ├── dto/
                    │   ├── AiModelsResponse.java
                    │   ├── ApiErrorResponse.java
                    │   ├── CaptchaResponse.java
                    │   ├── ChatEventPayloads.java
                    │   ├── ConversationPageResponse.java
                    │   ├── ConversationResponse.java
                    │   ├── CreateConversationRequest.java
                    │   ├── DeleteMessagesRequest.java
                    │   ├── LoginRequest.java
                    │   ├── LoginResponse.java
                    │   ├── MessageAttachment.java
                    │   ├── MessagePageResponse.java
                    │   ├── MessageResponse.java
                    │   ├── ProductRankingItem.java
                    │   ├── RefreshRequest.java
                    │   ├── RegionItem.java
                    │   ├── RegisterRequest.java
                    │   ├── SalesAggregate.java
                    │   ├── SalesSummary.java
                    │   ├── ShareLinkResponse.java
                    │   ├── SharedConversationResponse.java
                    │   ├── StoreRankingItem.java
                    │   ├── StreamMessageRequest.java
                    │   ├── TrendPoint.java
                    │   ├── UpdateConversationRequest.java
                    │   └── UserInfo.java
                    ├── exception/
                    │   ├── AuthException.java
                    │   ├── ChatRequestException.java
                    │   ├── ConversationNotFoundException.java
                    │   └── RateLimitExceededException.java
                    ├── model/
                    │   ├── Conversation.java
                    │   ├── Message.java
                    │   ├── MessageRole.java
                    │   ├── MessageStatus.java
                    │   ├── SysRefreshToken.java
                    │   └── SysUser.java
                    ├── persistence/
                    │   ├── AnalyticsMapper.java
                    │   ├── ConversationMapper.java
                    │   ├── MessageMapper.java
                    │   ├── MessageStatusTypeHandler.java
                    │   ├── SysPermissionMapper.java
                    │   ├── SysRefreshTokenMapper.java
                    │   ├── SysRoleMapper.java
                    │   ├── SysUserMapper.java
                    │   └── SysUserRoleMapper.java
                    ├── security/
                    │   ├── CurrentUserService.java
                    │   ├── JwtAuthFilter.java
                    │   ├── JwtTokenProvider.java
                    │   ├── RestAccessDeniedHandler.java
                    │   ├── RestAuthenticationEntryPoint.java
                    │   └── UserPrincipal.java
                    └── service/
                        ├── AdminDataSeeder.java
                        ├── AnalyticsService.java
                        ├── AuthService.java
                        ├── CaptchaService.java
                        ├── ChatRateLimiter.java
                        ├── ChatService.java
                        ├── ConversationService.java
                        ├── FileStorageService.java
                        ├── PreparedChat.java
                        ├── ResolvedAttachment.java
                        └── UploadCleanupService.java
```

## Frontend Structure (React/Vite)

```
frontend/
├── .dockerignore
├── .env.development
├── .env.example
├── .env.production
├── .eslintrc.cjs
├── .gitignore
├── .husky/
├── .prettierrc.json
├── Dockerfile
├── index.html
├── nginx.conf
├── node_modules/
├── package-lock.json
├── package.json
├── src/
│   ├── api/
│   │   ├── http.test.ts
│   │   └── http.ts
│   ├── components/
│   │   ├── Composer.tsx
│   │   └── MessageBubble.tsx
│   ├── constants/
│   │   ├── api.ts
│   │   ├── chat.ts
│   │   └── http.ts
│   ├── pages/
│   │   ├── ChatPage.tsx
│   │   ├── SharedConversationPage.tsx
│   │   └── chat/
│   │       ├── ChatMessages.tsx
│   │       ├── messages.ts
│   │       └── AttachmentPreview.tsx
│   ├── styles/
│   │   ├── attachments.css
│   │   ├── chat.css
│   │   ├── composer.css
│   │   └── layout.css
│   ├── types/
│   │   ├── axios.d.ts
│   │   └── chat.ts
│   └── main.tsx
├── stylelint.config.js
├── tsconfig.json
└── vite.config.ts
```

> **Note**: This document reflects the current project structure as of 2026-12-12.
> Based on the latest codebase state with Spring Boot 4.2 + Spring AI 2.1 backend
> and React/Vite frontend.