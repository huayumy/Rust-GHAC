# Rust-GHAC

**Rust-Grammar Highlighting And Completion** —— 一个面向 Rust 的 VS Code 补全与语法高亮增强插件。

> GHAC = **G**rammar **H**ighlighting **A**nd **C**ompletion

它不是 rust-analyzer 的替代品，而是和 rust-analyzer、Rust Syntax 并存的“增强层”：

- rust-analyzer 负责真正的类型检查、LSP 语义与项目级重构；
- Rust-GHAC 负责 **更全的上下文代码补全、代码片段、标准库知识、签名提示、Hover 和工作区符号索引**；
- 当 rust-analyzer 还没索引完、工作区不是 Cargo 项目，或者你只想快速敲出常用 Rust 结构时，GHAC 仍然可用。

---

## 为什么需要它？

Rust 的官方/常见插件组合通常只覆盖“语言服务器已经知道的东西”。实际编码时常遇到：

- 输入 `for`、`fn`、`match`、`impl` 时没有完整的代码骨架；
- 想写 `#[derive(...)]`、`#[cfg(...)]`、`#[tokio::main]` 时记不住属性名；
- 写 `use std::collections::` 时不知道有哪些集合；
- 在 `Vec`、`String`、`HashMap`、`Iterator` 上想找某个方法，补全列表不完整；
- 刚打开项目，rust-analyzer 还在索引，补全几乎为空；
- 项目内自定义类型/方法没有出现在补全里，或者不知道某字段是什么类型；
- 单文件 `.rs`、示例代码、非 Cargo 目录没有语言服务器。

Rust-GHAC 用一套轻量的 Rust 解析与索引来补齐这些场景。

---

## 功能

### 1. 上下文感知补全

根据光标位置自动切换补全模式：

| 场景 | 示例 | 行为 |
| --- | --- | --- |
| 成员访问 | `vec.`、`self.` | 推断接收者类型，列出字段/方法 |
| 路径 | `std::collections::`、`crate::foo::`、`Vec::` | 列出模块、类型、关联函数、枚举变体 |
| `use` | `use std::collections::` | 列出可导入项，支持 `use foo::{...}` 嵌套路径 |
| 属性 | `#[`、`#[derive(`、`#[cfg(` | 列出属性、derive Trait、cfg 条件 |
| 结构体字面量 | `User { ` | 列出字段并生成 `field: value` 占位符 |
| 普通表达式 | `let x = ` | 局部变量、参数、项目符号、标准库类型、宏、关键字、代码片段 |

### 2. 工作区索引

扫描工作区内的 `.rs` 文件，建立：

- `struct` / `enum` / `union` / `trait` / `type`；
- `impl` 固有方法与 Trait 实现方法；
- 字段、枚举变体及变体字段；
- 函数、常量、静态变量、宏、模块；
- 模块路径（`crate::foo::bar`）；
- `Cargo.toml` 的包名、依赖与 feature。

索引支持保存时增量更新、文件创建/删除、手动重建，并在状态栏显示统计。

### 3. 轻量类型推断

为了让 `.` 后面的补全尽量准确，GHAC 会做保守推断：

- 变量类型标注：`let v: Vec<String> = ...`；
- 常见构造器：`Vec::new()`、`String::from()`、`HashMap::new()`、`Box::new()`、`Some()`、`Ok()` 等；
- 函数/方法返回值：项目索引 + 标准库知识；
- 链式调用：`.iter().map(...).collect::<Vec<_>>()`、`.get(...).unwrap()`；
- `?` 与 `.await` 解包；
- 索引/切片元素类型；
- `as` 转换；
- 结构体字段与元组字段；
- `self` 在 `impl` 中的类型。

推断不了的接收者不会乱猜：只提供 `Clone`、`Into`、`ToString` 等通用方法，并在详情中标注“类型未知”。

### 4. 标准库知识库

内置常用 Rust 标准库 API 的签名、说明与补全，覆盖：

- 集合：`Vec`、`String`、`str`、`HashMap`、`HashSet`、`BTreeMap`、`BTreeSet`、`VecDeque`、`BinaryHeap`、`LinkedList`；
- 核心类型：`Option`、`Result`、`Box`、`Rc`、`Arc`、`Cell`、`RefCell`、`Mutex`、`RwLock`、`Cow`、`Ordering`；
- 迭代器：`map`、`filter`、`filter_map`、`fold`、`collect`、`zip`、`enumerate`、`rev`、`sum` 等；
- IO/文件：`Read`、`Write`、`BufRead`、`Seek`、`BufReader`、`BufWriter`、`File`、`OpenOptions`、`Metadata`；
- 路径/时间/线程/进程/网络：`Path`、`PathBuf`、`Duration`、`Instant`、`SystemTime`、`JoinHandle`、`Command`、`TcpStream`、`TcpListener`、`UdpSocket`；
- 字符串格式化、`std::fs`、`std::env`、`std::sync::mpsc`、`std::sync::atomic` 等模块的 `use` 补全。

方法补全会自动带上参数占位符，例如接受 `push` 后得到：

```rust
v.push(${1:value})
```

### 5. 代码片段

内置 60+ 个常用 Rust 片段，覆盖：

- 函数/主函数/异步函数/测试/异步测试；
- `struct`、`enum`、`trait`、`impl`、`mod tests`；
- `match`、`if let`、`while let`、`let else`、`for`、`loop`；
- 迭代器链、`collect`、`parse`、`?`；
- `println!`、`format!`、`vec!`、`dbg!`；
- derive/serde/tokio/cfg(test)；
- 文件读写、`HashMap`、`Mutex`、`Arc<Mutex<T>>`、`OnceLock` 等。

### 6. Hover 与签名提示

- 悬停工作区类型、函数、方法、字段、枚举变体：显示签名、文档、来源位置；
- 悬停标准库类型/方法：显示简化签名与常用说明；
- 函数/方法调用时显示参数列表，并高亮当前参数。

### 7. 语法高亮

- **语义高亮叠加**：为工作区中真实存在的类型、函数、宏、常量、模块、枚举变体叠加语义 token，补足纯 TextMate 语法无法区分“用户自定义符号”的问题；
- **内置 GHAC TextMate 语法**：完整覆盖注释、文档注释、字符串/原始字符串/字节字符串、字符与生命周期、数字后缀、属性、宏、路径、泛型、生命周期、格式说明符等。

> 默认 `.rs` 仍使用 `rust` 语言模式，以便 rust-analyzer 正常附加。GHAC 语法以 `Rust (GHAC)` 语言模式（`.rsghac`）提供；日常使用中，语义高亮叠加已经能带来明显的用户符号着色效果。

---

## 安装

### 从 VSIX 安装（推荐）

```bash
code --install-extension Rust-GHAC-1.0.0.vsix --force
```

然后在 VS Code 中执行 **Developer: Reload Window**，打开任意 `.rs` 文件即可。

### 手动安装

1. 打开 VS Code；
2. `Ctrl+Shift+P` → **Extensions: Install from VSIX...**；
3. 选择 `Rust-GHAC-1.0.0.vsix`；
4. 重新加载窗口。

---

## 使用

打开 Rust 文件，正常输入即可。几个例子：

```rust
use std::collections::;          // 补全 HashMap/HashSet/BTreeMap...

fn main() {
    let mut v: Vec<String> = Vec::new();
    v.;                          // push/pop/len/iter/get...
    v.push();                    // 参数占位符

    self.;                       // impl 内补全字段与方法
}

#[derive()]                      // 补全 Clone/Debug/Serialize...
#[tokio::main]                   // 属性补全
```

### 命令

| 命令 | 说明 |
| --- | --- |
| `Rust-GHAC: 重新索引 Rust 工作区` | 重新扫描所有 `.rs` 文件 |
| `Rust-GHAC: 显示索引状态与统计` | 文件/类型/方法/符号/模块/依赖统计 |
| `Rust-GHAC: 切换语义高亮` | 开关工作区符号语义着色 |
| `Rust-GHAC: 打开设置` | 打开本插件设置 |
| `Rust-GHAC: 显示日志` | 查看索引与错误日志 |

状态栏会显示 `GHAC <类型数>类型/<文件数>文件`，点击可查看统计。

### 配置

| 设置 | 默认 | 说明 |
| --- | --- | --- |
| `rust-ghac.enabled` | `true` | 总开关 |
| `rust-ghac.completion.enabled` | `true` | 补全开关 |
| `rust-ghac.completion.stdlib` | `true` | 标准库补全 |
| `rust-ghac.completion.snippets` | `true` | 代码片段补全 |
| `rust-ghac.completion.projectSymbols` | `true` | 工作区符号补全 |
| `rust-ghac.completion.autoParentheses` | `true` | 接受函数/方法时插入带参数的括号 |
| `rust-ghac.completion.maxItems` | `300` | 单次补全最大条目数 |
| `rust-ghac.index.maxFiles` | `3000` | 最多索引文件数 |
| `rust-ghac.index.maxFileSizeKB` | `1024` | 忽略超大文件 |
| `rust-ghac.index.exclude` | `target/.git/node_modules` | 索引排除 glob |
| `rust-ghac.semanticTokens.enabled` | `true` | 语义高亮 |
| `rust-ghac.hover.enabled` | `true` | Hover |
| `rust-ghac.signatureHelp.enabled` | `true` | 签名帮助 |
| `rust-ghac.trace` | `false` | 输出调试日志 |

---

## 与现有插件的关系

- **rust-analyzer**：保留并推荐继续启用。GHAC 的补全是附加 provider，不会关闭 rust-analyzer；两者条目可能并存，GHAC 的片段/标准库文档/工作区条目可作为补充。
- **Rust Syntax**：保留即可。GHAC 的语义高亮叠加在 TextMate 语法之上；GHAC 自带的完整语法只在 `Rust (GHAC)` 语言模式中使用。
- **Rust Test Lens / crates / Dependi**：互不冲突。

### 想使用 GHAC 完整语法？

把文件语言模式切换为 `Rust (GHAC)`，或使用 `.rsghac` 扩展名。注意：rust-analyzer 只附加到 `rust` 语言模式，切换到 GHAC 模式后 LSP 补全会减少；日常建议保持 `.rs`。

---

## 架构

```
Rust-GHAC/
├── extension.js              # VS Code 适配层：provider、索引、watcher、命令
├── src/
│   ├── text.js               # 词法遮罩、类型规范化、括号/泛型工具
│   ├── parser.js             # 单文件 Rust 项解析（类型/impl/trait/模块）
│   ├── indexer.js            # 工作区索引聚合、Cargo.toml 解析
│   ├── inference.js          # 作用域收集、表达式类型推断
│   ├── context.js            # 光标上下文（dot/path/use/attr/field）
│   ├── stdlib.js             # 标准库知识与模块树
│   ├── keywords.js           # 关键字/宏/属性/derive
│   ├── snippets.js           # 代码片段
│   ├── completion.js         # 补全引擎
│   ├── hover.js              # Hover
│   ├── signature.js          # 签名帮助
│   └── semantic.js           # 语义高亮
├── syntaxes/rust.tmLanguage.json
├── language-configuration.json
├── test/                     # 纯 Node 测试 + VS Code API mock
└── scripts/                  # 图标、打包、安装脚本
```

核心逻辑不依赖 VS Code API，可直接用 Node 测试。

---

## 开发与测试

```bash
node test/run-tests.js          # 核心 + 模拟 VS Code 适配层测试
python3 scripts/make-icon.py    # 重新生成图标
bash scripts/package-vsix.sh    # 打包 VSIX
bash scripts/install-local.sh   # 安装到本机 VS Code
```

要求：Node.js ≥ 18、VS Code ≥ 1.80。

---

## 已知限制

- 索引器是轻量正则 + 括号匹配实现，不是完整 Rust 编译器前端；极端宏、复杂 `where`、跨行泛型可能漏解析。
- 类型推断是保守启发式，复杂泛型、Trait 关联类型、宏生成代码可能推断不出；此时会退化为通用方法。
- 不索引外部 crate 的源码/API（Cargo 依赖只用于 `use` 根路径补全）；如需完整外部 API，请继续使用 rust-analyzer。
- 不做格式化、调试、重构、诊断；这些交给 rust-analyzer。
- 语义高亮是叠加层，个别主题下颜色可能受已有语义 token 影响，可用命令关闭。
- GHAC 语言模式与 rust-analyzer 不能同时附加到同一文件；这是 VS Code 语言 ID 机制决定的。

---

## 许可证与致谢

本项目代码以 MIT License 发布，见 [LICENSE](LICENSE)。

内置的 TextMate 语法派生自 [dustypomerleau/rust-syntax](https://github.com/dustypomerleau/rust-syntax)（MIT License，Copyright © 2020 Dustin Pomerleau），详见 [NOTICE](NOTICE)。

标准库签名与说明为手工整理的简化版本，仅用于编辑辅助；权威文档请参考 [doc.rust-lang.org](https://doc.rust-lang.org/)。
