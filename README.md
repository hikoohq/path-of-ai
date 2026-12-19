简体中文 | [English](./README_EN.md)

[![Hikoo](https://img.shields.io/badge/Project-Hikoo-blue)](https://github.com/hikoohq/hikoo)
[![Releases](https://img.shields.io/badge/Desktop-Releases-blue)](https://github.com/hikoohq/path-of-ai/releases/latest)
[![Website](https://img.shields.io/badge/Hikoo-Website-555)](https://hikoohq.com)
[![License](https://img.shields.io/badge/License-AGPL--3.0--only-green)](./LICENSE)

# 命途 · Path of AI — 多身份与本机引擎工作台

命途为本机 AI 引擎管理身份、账号与工具配置。它可以在 Hikoo 主应用中使用，也提供独立桌面窗口。

## 核心能力

- 用开放的身份声明保存提示词、标签、权限和工具组合。
- 默认身份沿用原生登录。自定义身份可按引擎能力选择本机原生登录、Hikoo 托管官方账号或兼容的万径通网关。支持托管登录的引擎可使用顺序账号池与轮转。
- 管理已安装的本机引擎，按适配器支持情况切换原生扩展的隔离设置，并从内置 CLI 终端使用引擎。
- 查看已接入的网关与引擎账号用量，以及可读取的配额状态。
- 从 Market of AI 采用身份模板，或发布可复用的身份声明。

## 下载安装

命途独立窗口安装包在本仓发布。请从 [Path of AI Releases](https://github.com/hikoohq/path-of-ai/releases/latest) 选择适合系统与架构的 `Path-of-AI-` 安装包。

在 Hikoo 内使用时，请从 [Hikoo Releases](https://github.com/hikoohq/hikoo/releases/latest) 选择对应的 `Hikoo-` 主应用安装包。

## 从源码构建

使用 Git、Node.js 22.12 或更新版本与 pnpm 10.31.0。从本仓根目录开始。

1. 在相邻目录检出底座，以 `vortex.ref` 指定的提交为准。已有相邻副本时跳过克隆。

   ```sh
   git clone https://github.com/hikoohq/vortex-of-ai.git ../vortex-of-ai
   git -C ../vortex-of-ai checkout --detach "$(cat vortex.ref)"
   ```

2. 在相邻的 `vortex-of-ai` 目录安装依赖并构建底座。

   ```sh
   (cd ../vortex-of-ai && pnpm install --frozen-lockfile && pnpm run build)
   ```

3. 在本仓安装依赖并构建插件与界面产物。

   ```sh
   pnpm install --frozen-lockfile && pnpm run build
   ```

运行 `pnpm run verify` 检查仓库健康、类型与依赖边界，并执行测试。

单独运行时可用 `pnpm run build` 构建插件、`pnpm run typecheck` 检查类型、`pnpm run test` 运行测试，或用 `pnpm run check:boundaries` 检查依赖边界。

## 相关仓库与许可

- [Hikoo 主仓](https://github.com/hikoohq/hikoo) 提供产品总览与主应用安装包。
- [Vortex of AI](https://github.com/hikoohq/vortex-of-ai) 提供桌面基座与插件运行时。
- 本仓采用 [AGPL-3.0-only](./LICENSE) 许可。
