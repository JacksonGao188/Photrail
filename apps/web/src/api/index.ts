/**
 * 前端 API 层的唯一入口。业务代码统一从 "@/api" 引入，
 * 具体实现按后端路由模块拆分在同目录下。
 */
export * from "@/api/client";
export * from "@/api/auth";
export * from "@/api/users";
export * from "@/api/posts";
export * from "@/api/chat";
export * from "@/api/uploads";
export * from "@/api/places";
export * from "@/api/guides";
export * from "@/api/routes";
export * from "@/api/assistant";
export * from "@/api/misc";
