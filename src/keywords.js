'use strict';

/** Rust keywords, macros, attributes and prelude names. */

const KEYWORDS = [
  ['as', '类型转换：`expr as Type`。'],
  ['async', '异步函数 / 异步块：`async fn`、`async { ... }`、`async move { ... }`。'],
  ['await', '等待 Future：`future.await`，只能在 async 上下文中使用。'],
  ['break', '跳出循环，可带标签：`break \'outer;`，也可从 loop 返回值。'],
  ['const', '常量项或常量泛型：`const MAX: usize = 10;`、`const fn`。'],
  ['continue', '继续下一次循环迭代。'],
  ['crate', '当前 crate 的根路径：`crate::module::item`。'],
  ['dyn', '动态分发 Trait 对象：`&dyn Trait`、`Box<dyn Trait>`。'],
  ['else', '`if ... else` 或 `else if` 分支。'],
  ['enum', '枚举定义；每个变体可携带元组或命名字段。'],
  ['extern', '外部 ABI 声明或外部 crate：`extern "C" fn`、`extern crate foo;`。'],
  ['false', '布尔字面量 false。'],
  ['fn', '函数定义：`fn name(args) -> Ret { ... }`。'],
  ['for', '迭代循环：`for item in iter { ... }`；也可用于 `impl Trait for Type`。'],
  ['if', '条件分支；`if let PATTERN = EXPR { ... }` 可解构。'],
  ['impl', '实现块：`impl Type { ... }` 或 `impl Trait for Type { ... }`。'],
  ['in', '`for ... in ...` 与闭包参数分隔符。'],
  ['let', '变量绑定；支持模式解构、`let ... else { ... };` 与类型标注。'],
  ['loop', '无限循环；可用 `break value` 返回值。'],
  ['match', '模式匹配；必须覆盖所有情况，用 `_` 兜底。'],
  ['mod', '模块声明：`mod foo;` 或内联 `mod foo { ... }`。'],
  ['move', '闭包 / async 块捕获所有权：`move || ...`。'],
  ['mut', '可变绑定或可变引用：`let mut x`、`&mut T`。'],
  ['pub', '可见性修饰：`pub`、`pub(crate)`、`pub(super)`、`pub(in path)`。'],
  ['ref', '按引用绑定：`let ref x = value;`（模式中少用，优先 `&`）。'],
  ['return', '从函数提前返回。'],
  ['self', '方法接收者；也指当前模块：`self::item`。'],
  ['Self', 'impl 块中当前类型的别名。'],
  ['static', '静态变量或 `\'static` 生命周期：`static GLOBAL: T = ...;`。'],
  ['struct', '结构体定义：命名字段、元组结构体或单元结构体。'],
  ['super', '父模块路径：`super::item`。'],
  ['trait', 'Trait 定义；可包含方法、关联类型与关联常量。'],
  ['true', '布尔字面量 true。'],
  ['type', '类型别名：`type Result<T> = std::result::Result<T, Error>;`。'],
  ['union', '联合体（unsafe 访问字段）。'],
  ['unsafe', '不安全代码块 / 函数 / Trait：调用 unsafe API 时必须显式标记。'],
  ['use', '导入路径：`use std::collections::HashMap;`。'],
  ['where', '泛型约束：`fn f<T>() where T: Clone { ... }`。'],
  ['while', '条件循环；`while let PATTERN = EXPR { ... }` 可解构。'],
  ['macro_rules', '声明式宏定义：`macro_rules! name { ... }`。'],
  // Reserved / contextual keywords
  ['abstract', '保留关键字（未使用）。'],
  ['become', '保留关键字（未使用）。'],
  ['box', '保留关键字；标准库分配请使用 `Box::new`。'],
  ['do', '保留关键字（未使用）。'],
  ['final', '保留关键字（未使用）。'],
  ['macro', '保留关键字；声明宏请用 `macro_rules!`。'],
  ['override', '保留关键字（未使用）。'],
  ['priv', '保留关键字（未使用）。'],
  ['try', '保留关键字；错误传播请使用 `?` 运算符。'],
  ['typeof', '保留关键字（未使用）。'],
  ['unsized', '保留关键字；使用 `?Sized` 约束。'],
  ['virtual', '保留关键字（未使用）。'],
  ['yield', '保留关键字（生成器未稳定）。']
];

const MACROS = {
  'println': {
    sig: 'println!($($arg:tt)*)',
    params: ['fmt', 'args...'],
    doc: '向标准输出打印一行并换行。支持 `{}`、`{:?}`、`{:#?}`、`{name}` 等格式说明符。',
    snippet: 'println!("${1:Hello, world!}");'
  },
  'print': {
    sig: 'print!($($arg:tt)*)',
    params: ['fmt', 'args...'],
    doc: '向标准输出打印，不追加换行；通常需要手动 `flush` 或末尾换行。',
    snippet: 'print!("${1:...}");'
  },
  'eprintln': {
    sig: 'eprintln!($($arg:tt)*)',
    params: ['fmt', 'args...'],
    doc: '向标准错误打印一行并换行（适合诊断日志）。',
    snippet: 'eprintln!("${1:...}");'
  },
  'eprint': {
    sig: 'eprint!($($arg:tt)*)',
    params: ['fmt', 'args...'],
    doc: '向标准错误打印，不追加换行。',
    snippet: 'eprint!("${1:...}");'
  },
  'format': {
    sig: 'format!($($arg:tt)*) -> String',
    params: ['fmt', 'args...'],
    doc: '按格式说明符构造 `String`，不会打印。',
    snippet: 'format!("${1:...}")'
  },
  'write': {
    sig: 'write!($dst:expr, $($arg:tt)*) -> io::Result<()>',
    params: ['dst', 'fmt', 'args...'],
    doc: '向实现 `fmt::Write` 的缓冲区写入格式化文本（`io::Write` 对应 `write!` 宏也可用）。',
    snippet: 'write!(${1:dst}, ${2:"..."})'
  },
  'writeln': {
    sig: 'writeln!($dst:expr, $($arg:tt)*) -> io::Result<()>',
    params: ['dst', 'fmt', 'args...'],
    doc: '与 `write!` 相同，但追加换行。',
    snippet: 'writeln!(${1:dst}, ${2:"..."})'
  },
  'vec': {
    sig: 'vec![$($elem:expr),*]',
    params: ['elements...'],
    doc: '创建 `Vec`：`vec![1, 2, 3]` 或 `vec![0; n]`。',
    snippet: 'vec![${1}]'
  },
  'dbg': {
    sig: 'dbg!($($val:expr),*) -> T',
    params: ['value...'],
    doc: '打印文件名、行号、表达式与值，并原样返回该值（适合临时调试）。',
    snippet: 'dbg!(${1:value})'
  },
  'assert': {
    sig: 'assert!($cond:expr, $($arg:tt)*)',
    params: ['condition', 'message...'],
    doc: '断言条件为 true，否则 panic。',
    snippet: 'assert!(${1:condition}, ${2:"message"})'
  },
  'assert_eq': {
    sig: 'assert_eq!($left:expr, $right:expr, $($arg:tt)*)',
    params: ['left', 'right', 'message...'],
    doc: '断言左右相等（要求 `PartialEq` + `Debug`），失败时打印双方值。',
    snippet: 'assert_eq!(${1:left}, ${2:right})'
  },
  'assert_ne': {
    sig: 'assert_ne!($left:expr, $right:expr, $($arg:tt)*)',
    params: ['left', 'right', 'message...'],
    doc: '断言左右不相等。',
    snippet: 'assert_ne!(${1:left}, ${2:right})'
  },
  'debug_assert': {
    sig: 'debug_assert!($cond:expr, $($arg:tt)*)',
    params: ['condition', 'message...'],
    doc: '仅在 debug 构建中启用的断言。',
    snippet: 'debug_assert!(${1:condition})'
  },
  'debug_assert_eq': {
    sig: 'debug_assert_eq!($left:expr, $right:expr)',
    params: ['left', 'right'],
    doc: '仅在 debug 构建中启用的相等断言。',
    snippet: 'debug_assert_eq!(${1:left}, ${2:right})'
  },
  'debug_assert_ne': {
    sig: 'debug_assert_ne!($left:expr, $right:expr)',
    params: ['left', 'right'],
    doc: '仅在 debug 构建中启用的不等断言。',
    snippet: 'debug_assert_ne!(${1:left}, ${2:right})'
  },
  'panic': {
    sig: 'panic!($($arg:tt)*) -> !',
    params: ['message...'],
    doc: '立即 panic，展开调用栈（可用 `RUST_BACKTRACE=1` 查看）。',
    snippet: 'panic!("${1:message}")'
  },
  'todo': {
    sig: 'todo!($($arg:tt)*) -> !',
    params: ['message...'],
    doc: '标记尚未实现的代码，运行到此处会 panic。',
    snippet: 'todo!("${1:implement me}")'
  },
  'unimplemented': {
    sig: 'unimplemented!($($arg:tt)*) -> !',
    params: ['message...'],
    doc: '标记未实现分支，运行到此处会 panic。',
    snippet: 'unimplemented!("${1:not implemented}")'
  },
  'unreachable': {
    sig: 'unreachable!($($arg:tt)*) -> !',
    params: ['message...'],
    doc: '声明该分支不可能到达；若到达则 panic。',
    snippet: 'unreachable!()'
  },
  'matches': {
    sig: 'matches!($expr:expr, $pat:pat $(if $guard:expr)?) -> bool',
    params: ['expression', 'pattern'],
    doc: '判断表达式是否匹配给定模式，等价于 `match { pat => true, _ => false }`。',
    snippet: 'matches!(${1:expr}, ${2:pattern})'
  },
  'format_args': {
    sig: 'format_args!($($arg:tt)*) -> Arguments',
    params: ['fmt', 'args...'],
    doc: '构造 `fmt::Arguments`，通常无需直接调用（被 println!/format! 使用）。',
    snippet: 'format_args!(${1:"..."})'
  },
  'include_str': {
    sig: 'include_str!($path:expr) -> &\'static str',
    params: ['path'],
    doc: '编译期把 UTF-8 文本文件内容包含为字符串字面量。',
    snippet: 'include_str!("${1:path}")'
  },
  'include_bytes': {
    sig: 'include_bytes!($path:expr) -> &\'static [u8; N]',
    params: ['path'],
    doc: '编译期把文件内容包含为字节数组。',
    snippet: 'include_bytes!("${1:path}")'
  },
  'include': {
    sig: 'include!($path:expr)',
    params: ['path'],
    doc: '编译期包含一个表达式或项文件。',
    snippet: 'include!("${1:path}")'
  },
  'env': {
    sig: 'env!($name:expr) -> &\'static str',
    params: ['name'],
    doc: '编译期读取环境变量；未设置则编译失败。',
    snippet: 'env!("${1:VAR}")'
  },
  'option_env': {
    sig: 'option_env!($name:expr) -> Option<&\'static str>',
    params: ['name'],
    doc: '编译期读取环境变量；未设置返回 `None`。',
    snippet: 'option_env!("${1:VAR}")'
  },
  'concat': {
    sig: 'concat!($($arg:literal),*) -> &\'static str',
    params: ['literals...'],
    doc: '编译期拼接字符串字面量。',
    snippet: 'concat!("${1:a}", "${2:b}")'
  },
  'stringify': {
    sig: 'stringify!($($t:tt)*) -> &\'static str',
    params: ['tokens...'],
    doc: '把 token 序列转成字符串字面量。',
    snippet: 'stringify!(${1:expr})'
  },
  'line': {
    sig: 'line!() -> u32',
    params: [],
    doc: '当前行号（编译期常量）。',
    snippet: 'line!()'
  },
  'column': {
    sig: 'column!() -> u32',
    params: [],
    doc: '当前列号（编译期常量）。',
    snippet: 'column!()'
  },
  'file': {
    sig: 'file!() -> &\'static str',
    params: [],
    doc: '当前源文件名（编译期常量）。',
    snippet: 'file!()'
  },
  'module_path': {
    sig: 'module_path!() -> &\'static str',
    params: [],
    doc: '当前模块路径（编译期常量）。',
    snippet: 'module_path!()'
  },
  'cfg': {
    sig: 'cfg!($predicate:meta) -> bool',
    params: ['predicate'],
    doc: '编译期条件判断，例如 `cfg!(debug_assertions)`。',
    snippet: 'cfg!(${1:debug_assertions})'
  },
  'compile_error': {
    sig: 'compile_error!($msg:expr)',
    params: ['message'],
    doc: '在编译期产生错误，常用于 `cfg` 分支。',
    snippet: 'compile_error!("${1:message}")'
  },
  'thread_local': {
    sig: 'thread_local! { static $name: $ty = $init; }',
    params: ['declaration'],
    doc: '声明线程局部变量；访问时使用 `.with(|v| ...)`。',
    snippet: 'thread_local! {\n    static ${1:NAME}: ${2:RefCell<T>} = ${3:RefCell::new(...)};\n}'
  },
  'try': {
    sig: 'try!($expr:expr)',
    params: ['expression'],
    doc: '旧版错误传播宏；现代 Rust 请直接使用 `?`。',
    snippet: 'try!(${1:expr})'
  }
};

const ATTRIBUTES = [
  ['derive', '派生 Trait：`#[derive(Debug, Clone, PartialEq)]`。', '#[derive(${1:Debug, Clone})]'],
  ['cfg', '条件编译：`#[cfg(test)]`、`#[cfg(feature = "serde")]`。', '#[cfg(${1:test})]'],
  ['cfg_attr', '条件地应用另一个属性：`#[cfg_attr(feature = "serde", derive(Serialize))]`。', '#[cfg_attr(${1:feature = "x"}, ${2:derive(...)})]'],
  ['test', '标记测试函数；需 `#[cfg(test)]` 模块或集成测试。', '#[test]'],
  ['ignore', '跳过该测试（可注明原因）。', '#[ignore = "${1:reason}"]'],
  ['should_panic', '断言测试会 panic（可指定期望信息）。', '#[should_panic]'],
  ['bench', '标记 benchmark（需 nightly bench 框架）。', '#[bench]'],
  ['allow', '降低 lint 级别：`#[allow(dead_code)]`。', '#[allow(${1:dead_code})]'],
  ['warn', '将 lint 提升为警告。', '#[warn(${1:unused_variables})]'],
  ['deny', '将 lint 提升为错误。', '#[deny(${1:warnings})]'],
  ['forbid', '禁止后续覆盖该 lint 的允许设置。', '#[forbid(${1:unsafe_code})]'],
  ['inline', '内联提示：`#[inline]`、`#[inline(always)]`、`#[inline(never)]`。', '#[inline]'],
  ['cold', '标记冷路径以优化代码布局。', '#[cold]'],
  ['must_use', '返回值未使用时给出警告。', '#[must_use = "${1:why}"]'],
  ['deprecated', '标记弃用项并提供替代说明。', '#[deprecated(note = "${1:use X instead}")]'],
  ['doc', '文档属性：`#[doc = "..."]` 或 `#[doc(hidden)]`。', '#[doc = "${1:...}"]'],
  ['repr', '内存布局：`#[repr(C)]`、`#[repr(transparent)]`、`#[repr(u8)]`。', '#[repr(${1:C})]'],
  ['non_exhaustive', '允许后续添加枚举变体/结构体字段而不破坏兼容性。', '#[non_exhaustive]'],
  ['no_mangle', '禁用符号名修饰（extern 导出时常用）。', '#[no_mangle]'],
  ['link_name', '为外部符号指定链接名。', '#[link_name = "${1:name}"]'],
  ['link_section', '指定符号所在链接段。', '#[link_section = "${1:.text}"]'],
  ['export_name', '指定导出符号名。', '#[export_name = "${1:name}"]'],
  ['used', '阻止编译器丢弃该 static。', '#[used]'],
  ['global_allocator', '标记全局分配器。', '#[global_allocator]'],
  ['panic_handler', '标记 no_std 的 panic 处理函数。', '#[panic_handler]'],
  ['alloc_error_handler', '标记分配失败处理函数（nightly）。', '#[alloc_error_handler]'],
  ['proc_macro', '定义函数式过程宏。', '#[proc_macro]'],
  ['proc_macro_derive', '定义 derive 过程宏。', '#[proc_macro_derive(${1:Name})]'],
  ['proc_macro_attribute', '定义属性过程宏。', '#[proc_macro_attribute]'],
  ['macro_export', '把 `macro_rules!` 宏导出到 crate 根。', '#[macro_export]'],
  ['macro_use', '从外部 crate 导入宏。', '#[macro_use]'],
  ['path', '为 `mod` 指定源文件路径。', '#[path = "${1:file.rs}"]'],
  ['target_feature', '启用目标特性：`#[target_feature(enable = "avx2")]`。', '#[target_feature(enable = "${1:avx2}")]'],
  ['track_caller', '让 `Location::caller()` 指向调用者。', '#[track_caller]'],
  ['no_std', 'Crate 级属性：不使用标准库。', '#![no_std]'],
  ['no_main', 'Crate 级属性：不生成 main 入口。', '#![no_main]'],
  ['feature', 'Crate 级属性：启用 nightly 特性。', '#![feature(${1:...})]'],
  ['windows_subsystem', 'Windows 子系统设置。', '#![windows_subsystem = "${1:windows}"]'],
  ['serde', 'Serde 容器/字段属性。', '#[serde(${1:rename_all = "camelCase"})]'],
  ['async_trait', 'async-trait crate 的属性宏。', '#[async_trait]'],
  ['tokio::main', 'Tokio 异步主函数属性。', '#[tokio::main]'],
  ['tokio::test', 'Tokio 异步测试属性。', '#[tokio::test]'],
  ['tracing::instrument', '为函数自动创建 tracing span。', '#[tracing::instrument]']
];

const DERIVES = [
  ['Clone', '逐字段克隆，要求所有字段实现 Clone。'],
  ['Copy', '按位复制，要求所有字段实现 Copy；隐式复制而非移动。'],
  ['Debug', '生成调试格式化，支持 `{:?}` / `{:#?}`。'],
  ['Default', '生成 `Default::default()`，使用各字段默认值。'],
  ['PartialEq', '生成 `==` / `!=`。'],
  ['Eq', '标记全等关系（需同时 PartialEq），可用于 HashMap 键。'],
  ['PartialOrd', '生成 `<`、`<=`、`>`、`>=`。'],
  ['Ord', '全序关系（需同时 Eq + PartialOrd），可用于 BTreeMap 键。'],
  ['Hash', '生成哈希实现，可用于 HashMap/HashSet 键。'],
  ['Serialize', 'serde 序列化（需要 serde 依赖与 derive feature）。'],
  ['Deserialize', 'serde 反序列化（需要 serde 依赖与 derive feature）。'],
  ['Error', 'thiserror 错误实现（需要 thiserror 依赖）。'],
  ['Builder', 'derive_builder 生成 Builder（第三方）。'],
  ['EnumIter', 'strum 生成枚举迭代器（第三方）。'],
  ['ValueEnum', 'clap 生成命令行枚举（第三方）。'],
  ['Parser', 'clap 生成命令行解析器（第三方）。']
];

const PRIMITIVES = {
  bool: '布尔类型：`true` / `false`。',
  char: 'Unicode 标量值（4 字节），使用单引号：`\'a\'`。',
  str: '字符串切片（通常以 `&str` 使用），UTF-8 编码、不可增长。',
  String: '可增长的 UTF-8 字符串。',
  u8: '8 位无符号整数（0..=255）。',
  u16: '16 位无符号整数。',
  u32: '32 位无符号整数。',
  u64: '64 位无符号整数。',
  u128: '128 位无符号整数。',
  usize: '指针宽度的无符号整数，用于长度/索引。',
  i8: '8 位有符号整数。',
  i16: '16 位有符号整数。',
  i32: '32 位有符号整数（整数字面量默认类型）。',
  i64: '64 位有符号整数。',
  i128: '128 位有符号整数。',
  isize: '指针宽度的有符号整数。',
  f32: '32 位 IEEE-754 浮点数。',
  f64: '64 位 IEEE-754 浮点数（浮点字面量默认类型）。',
  '()': '单元类型，表示“无返回值”。',
  '!': 'never 类型，表示永不返回（如 panic!）。'
};

const PRELUDE_TYPES = ['Vec', 'String', 'Option', 'Result', 'Box', 'ToString', 'ToOwned', 'Clone', 'Copy', 'Default', 'Drop', 'Eq', 'PartialEq', 'PartialOrd', 'Ord', 'AsRef', 'AsMut', 'Into', 'From', 'Iterator', 'Extend', 'IntoIterator', 'DoubleEndedIterator', 'ExactSizeIterator', 'Fn', 'FnMut', 'FnOnce'];

const PRELUDE_VALUES = [
  ['Some', 'Option 的“有值”变体：`Some(value)`。'],
  ['None', 'Option 的空变体。'],
  ['Ok', 'Result 的成功变体：`Ok(value)`。'],
  ['Err', 'Result 的错误变体：`Err(error)`。']
];

const CFG_VALUES = [
  ['test', '当前为测试构建。'],
  ['debug_assertions', '启用了调试断言（通常为 debug 构建）。'],
  ['unix', '目标为 Unix 家族。'],
  ['windows', '目标为 Windows。'],
  ['target_os', '目标操作系统，例如 `"linux"`、`"macos"`、`"windows"`。'],
  ['target_arch', '目标架构，例如 `"x86_64"`、`"aarch64"`。'],
  ['target_family', '目标家族，例如 `"unix"`、`"windows"`。'],
  ['target_pointer_width', '指针宽度，例如 `"64"`。'],
  ['target_endian', '端序，例如 `"little"`。'],
  ['feature', 'Cargo feature，例如 `feature = "serde"`。'],
  ['docsrs', '在 docs.rs 构建时为真。'],
  ['not', '条件取反：`not(target_os = "windows")`。'],
  ['any', '任一条件成立。'],
  ['all', '所有条件成立。']
];

module.exports = {
  KEYWORDS,
  MACROS,
  ATTRIBUTES,
  DERIVES,
  PRIMITIVES,
  PRELUDE_TYPES,
  PRELUDE_VALUES,
  CFG_VALUES
};
