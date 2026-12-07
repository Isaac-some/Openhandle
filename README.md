# Openhandle Agent Workflow Builder

Agent 工作流编排交互原型，用真实算子数据验证节点连接、字段映射、条件分流、表达式筛选、二路聚合、运行前校验和数据守恒。

- 代码仓库：[Isaac-some/Openhandle](https://github.com/Isaac-some/Openhandle)
- [二期原型](https://isaac-some.github.io/Openhandle/)，原有 `?prototype=phase2` 链接也可访问
- 部署记录：[GitHub Actions](https://github.com/Isaac-some/Openhandle/actions/workflows/deploy-pages.yml)
- 完整交接：[HANDOFF.md](./HANDOFF.md)
- 产品决策：[PRODUCT.md](./PRODUCT.md)
- 视觉规范：[DESIGN.md](./DESIGN.md)

## 已实现的主要能力

- 可视化编排、算子和 Flow 检索、拖入画布及工作流版本示例。
- 输入与输出字段配置、显式上游字段映射、引用复制及配置校验。
- 单条样本模拟试跑、浏览器内试跑历史及 Diagnoser 交互演示。

## 新电脑快速开始

先安装 Git 和 Node.js 22 LTS。然后执行：

```bash
cd "<你准备存放项目的目录>"
git clone https://github.com/Isaac-some/Openhandle.git
cd Openhandle
npm ci
npm test
npm run lint
npm run build:pages
npm run dev:pages
```

开发服务启动后，按终端打印的地址访问，默认为 `http://localhost:5173/Openhandle/`。

## 命令说明

| 命令 | 用途 | 当前状态 |
| --- | --- | --- |
| `npm run dev:pages` | 启动与 GitHub Pages 同入口的本地开发服务 | 推荐 |
| `npm run build:pages` | 构建 `pages-dist/` 静态站点 | 正式发布路径 |
| `npm run preview:pages` | 预览已生成的 Pages 构建 | 需先运行 `build:pages` |
| `npm test` | 运行 Vitest 工作流规则测试 | 当前测试集 |
| `npm run lint` | 运行 ESLint | 发布必须通过 |
| `npm run build` | 构建 Vinext/Sites 路径 | 非正式发布路径 |
| `npm run dev` | 启动 Vinext/Sites 本地路径 | 已知首页 500，不要用于日常开发 |

## 重要的数据边界

Git 保存源码、锁定依赖、算子数据和演示素材。当前原型的试跑历史保存在当前浏览器。初版浏览器草稿的备份方式见交接文档。

请在换电脑前通读 [HANDOFF.md](./HANDOFF.md)，其中详细列出了会同步和不会同步的内容、架构、已知问题、发布流程与接手检查清单。
