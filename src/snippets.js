'use strict';

/**
 * Hand-written Rust snippets. Labels are human friendly; filterText is what
 * the user actually types (e.g. "for").
 */

const SNIPPETS = [
  {
    label: 'fn 函数',
    filterText: 'fn',
    detail: '函数定义',
    insertText: 'fn ${1:name}(${2}) {\n\t$0\n}',
    doc: '定义一个函数；补全后按 Tab 在名称/参数间跳转。'
  },
  {
    label: 'fn 带返回值',
    filterText: 'fnret',
    detail: '函数定义（带返回类型）',
    insertText: 'fn ${1:name}(${2}) -> ${3:Type} {\n\t$0\n}',
    doc: '带返回类型的函数。'
  },
  {
    label: 'pub fn 公开函数',
    filterText: 'pubfn',
    detail: '公开函数',
    insertText: 'pub fn ${1:name}(${2}) -> ${3:Type} {\n\t$0\n}',
    doc: '公开函数；记得在需要时补充文档注释。'
  },
  {
    label: 'main 入口',
    filterText: 'main',
    detail: '程序入口',
    insertText: 'fn main() {\n\t$0\n}',
    doc: '二进制 crate 的入口函数。'
  },
  {
    label: 'main 返回 Result',
    filterText: 'mainresult',
    detail: '可返回错误的 main',
    insertText: 'fn main() -> Result<(), Box<dyn std::error::Error>> {\n\t$0\n\tOk(())\n}',
    doc: '允许在 main 中使用 `?` 传播错误。'
  },
  {
    label: 'async fn 异步函数',
    filterText: 'asyncfn',
    detail: '异步函数',
    insertText: 'async fn ${1:name}(${2}) -> ${3:Type} {\n\t$0\n}',
    doc: '异步函数；调用时需要 `.await` 与异步运行时。'
  },
  {
    label: 'struct 结构体',
    filterText: 'struct',
    detail: '命名字段结构体',
    insertText: 'struct ${1:Name} {\n\t${2:field}: ${3:Type},\n}',
    doc: '命名字段结构体。'
  },
  {
    label: 'struct 元组结构体',
    filterText: 'tuplestruct',
    detail: '元组结构体',
    insertText: 'struct ${1:Name}(${2:Type});',
    doc: '元组结构体，用 `.0` 访问字段。'
  },
  {
    label: 'struct derive',
    filterText: 'structderive',
    detail: '带 derive 的结构体',
    insertText: '#[derive(${1:Debug, Clone})]\nstruct ${2:Name} {\n\t${3:field}: ${4:Type},\n}',
    doc: '带常用 derive 的结构体骨架。'
  },
  {
    label: 'enum 枚举',
    filterText: 'enum',
    detail: '枚举定义',
    insertText: 'enum ${1:Name} {\n\t${2:Variant},\n}',
    doc: '枚举定义。'
  },
  {
    label: 'trait Trait',
    filterText: 'trait',
    detail: 'Trait 定义',
    insertText: 'trait ${1:Name} {\n\tfn ${2:method}(&self) -> ${3:Type};\n}',
    doc: 'Trait 定义。'
  },
  {
    label: 'impl 实现块',
    filterText: 'impl',
    detail: '固有实现',
    insertText: 'impl ${1:Type} {\n\t$0\n}',
    doc: '为类型添加固有方法。'
  },
  {
    label: 'impl Trait for 类型',
    filterText: 'implfor',
    detail: 'Trait 实现',
    insertText: 'impl ${1:Trait} for ${2:Type} {\n\t$0\n}',
    doc: '实现 Trait。'
  },
  {
    label: 'impl Display',
    filterText: 'impldisplay',
    detail: '实现 Display',
    insertText: 'impl std::fmt::Display for ${1:Type} {\n\tfn fmt(&self, f: &mut std::fmt::Formatter<\'_>) -> std::fmt::Result {\n\t\twrite!(f, "${2:{}}", ${3:self.0})\n\t}\n}',
    doc: '为类型实现用户可读格式化。'
  },
  {
    label: 'mod 模块',
    filterText: 'mod',
    detail: '内联模块',
    insertText: 'mod ${1:name} {\n\t$0\n}',
    doc: '内联模块。'
  },
  {
    label: 'mod tests 测试模块',
    filterText: 'modtests',
    detail: '测试模块骨架',
    insertText: '#[cfg(test)]\nmod tests {\n\tuse super::*;\n\n\t#[test]\n\tfn ${1:it_works}() {\n\t\t$0\n\t}\n}',
    doc: '单元测试模块；`use super::*` 导入父模块。'
  },
  {
    label: '#[test] 测试函数',
    filterText: 'test',
    detail: '测试函数',
    insertText: '#[test]\nfn ${1:test_name}() {\n\t$0\n}',
    doc: '标记一个测试函数。'
  },
  {
    label: '#[tokio::test] 异步测试',
    filterText: 'tokiotest',
    detail: 'Tokio 异步测试',
    insertText: '#[tokio::test]\nasync fn ${1:test_name}() {\n\t$0\n}',
    doc: '需要 tokio 依赖与宏特性。'
  },
  {
    label: '#[tokio::main] 异步入口',
    filterText: 'tokio',
    detail: 'Tokio 主函数',
    insertText: '#[tokio::main]\nasync fn main() -> ${1:anyhow::Result<()>} {\n\t$0\n\tOk(())\n}',
    doc: 'Tokio 异步运行时入口。'
  },
  {
    label: 'match 模式匹配',
    filterText: 'match',
    detail: 'match 表达式',
    insertText: 'match ${1:value} {\n\t${2:pattern} => ${3:expr},\n\t_ => $0,\n}',
    doc: '模式匹配；`_` 兜底。'
  },
  {
    label: 'match Option',
    filterText: 'matchoption',
    detail: '匹配 Option',
    insertText: 'match ${1:option} {\n\tSome(${2:value}) => ${3:expr},\n\tNone => $0,\n}',
    doc: '匹配 Option 的 Some/None。'
  },
  {
    label: 'match Result',
    filterText: 'matchresult',
    detail: '匹配 Result',
    insertText: 'match ${1:result} {\n\tOk(${2:value}) => ${3:expr},\n\tErr(${4:err}) => $0,\n}',
    doc: '匹配 Result 的 Ok/Err。'
  },
  {
    label: 'if let Some',
    filterText: 'iflet',
    detail: 'if let 解构',
    insertText: 'if let Some(${1:value}) = ${2:option} {\n\t$0\n}',
    doc: '只在 Some 时进入分支。'
  },
  {
    label: 'while let Some',
    filterText: 'whilelet',
    detail: 'while let 循环',
    insertText: 'while let Some(${1:value}) = ${2:iter.next()} {\n\t$0\n}',
    doc: '循环解构直到 None。'
  },
  {
    label: 'let else',
    filterText: 'letelse',
    detail: 'let ... else',
    insertText: 'let ${1:value} = ${2:expr} else {\n\t$0\n};',
    doc: '绑定失败时执行 else 分支（必须发散）。'
  },
  {
    label: 'for 循环',
    filterText: 'for',
    detail: 'for ... in ...',
    insertText: 'for ${1:item} in ${2:iter} {\n\t$0\n}',
    doc: '迭代循环。'
  },
  {
    label: 'loop 循环',
    filterText: 'loop',
    detail: '无限循环',
    insertText: 'loop {\n\t$0\n}',
    doc: '无限循环；用 `break value` 返回值。'
  },
  {
    label: 'while 循环',
    filterText: 'while',
    detail: '条件循环',
    insertText: 'while ${1:condition} {\n\t$0\n}',
    doc: '条件循环。'
  },
  {
    label: 'if / else',
    filterText: 'if',
    detail: '条件分支',
    insertText: 'if ${1:condition} {\n\t$0\n} else {\n\t\n}',
    doc: '条件分支。'
  },
  {
    label: 'closure 闭包',
    filterText: 'closure',
    detail: '闭包',
    insertText: '|${1:args}| ${2:expr}',
    doc: '闭包；需要移动捕获时在前面加 `move`。'
  },
  {
    label: 'thread::spawn 线程',
    filterText: 'spawn',
    detail: '创建线程',
    insertText: 'std::thread::spawn(move || {\n\t$0\n});',
    doc: '启动新线程并返回 JoinHandle。'
  },
  {
    label: 'iterator chain 迭代器链',
    filterText: 'iterchain',
    detail: 'iter/map/collect 链',
    insertText: '${1:collection}\n\t.iter()\n\t.map(|${2:x}| ${3:x})\n\t.collect::<Vec<_>>()',
    doc: '常见迭代器处理链。'
  },
  {
    label: 'collect Vec',
    filterText: 'collect',
    detail: '收集为 Vec',
    insertText: '.collect::<Vec<_>>()',
    doc: '把迭代器收集为 Vec。'
  },
  {
    label: 'parse 解析',
    filterText: 'parse',
    detail: '解析字符串',
    insertText: '.parse::<${1:i32}>()?',
    doc: '解析为指定类型并传播错误。'
  },
  {
    label: 'unwrap_or_else',
    filterText: 'unwraporelse',
    detail: '惰性默认值',
    insertText: '.unwrap_or_else(|${1:err}| ${2:default})',
    doc: '失败时调用闭包生成默认值。'
  },
  {
    label: '? 错误传播',
    filterText: 'tryop',
    detail: '? 运算符',
    insertText: '?',
    doc: '在返回 Result/Option 的函数中提前传播错误。'
  },
  {
    label: 'println! 打印',
    filterText: 'println',
    detail: '打印一行',
    insertText: 'println!("${1:{}}", ${2:value});',
    doc: '向 stdout 打印一行。'
  },
  {
    label: 'format! 格式化',
    filterText: 'format',
    detail: '构造 String',
    insertText: 'format!("${1:{}}", ${2:value})',
    doc: '按格式说明符构造 String。'
  },
  {
    label: 'vec! 动态数组',
    filterText: 'vec',
    detail: '创建 Vec',
    insertText: 'vec![${1}]',
    doc: '创建 Vec。'
  },
  {
    label: 'dbg! 调试',
    filterText: 'dbg',
    detail: '调试打印并返回',
    insertText: 'dbg!(${1:value})',
    doc: '打印表达式、文件、行号与值。'
  },
  {
    label: '#[derive(...)]',
    filterText: 'derive',
    detail: '派生 Trait',
    insertText: '#[derive(${1:Debug, Clone})]',
    doc: '派生常用 Trait。'
  },
  {
    label: 'serde derive',
    filterText: 'serde',
    detail: 'Serde 序列化',
    insertText: '#[derive(serde::Serialize, serde::Deserialize)]',
    doc: '需要 serde 依赖并启用 derive。'
  },
  {
    label: 'cfg(test) 模块',
    filterText: 'cfgtest',
    detail: '条件编译测试',
    insertText: '#[cfg(test)]\nmod tests {\n\tuse super::*;\n\n\t#[test]\n\tfn ${1:test}() {\n\t\t$0\n\t}\n}',
    doc: '测试构建才编译的模块。'
  },
  {
    label: 'read_to_string 读文件',
    filterText: 'readfile',
    detail: '读取文件为 String',
    insertText: 'std::fs::read_to_string(${1:path})?',
    doc: '需要函数返回 Result。'
  },
  {
    label: 'write 写文件',
    filterText: 'writefile',
    detail: '写入文件',
    insertText: 'std::fs::write(${1:path}, ${2:contents})?',
    doc: '创建/截断并写入。'
  },
  {
    label: 'HashMap::new',
    filterText: 'hashmap',
    detail: '创建 HashMap',
    insertText: 'std::collections::HashMap::new()',
    doc: '创建空 HashMap。'
  },
  {
    label: 'Mutex::new',
    filterText: 'mutex',
    detail: '创建互斥锁',
    insertText: 'std::sync::Mutex::new(${1:value})',
    doc: '创建 Mutex；用 `.lock().unwrap()` 访问。'
  },
  {
    label: 'Arc<Mutex<T>>',
    filterText: 'arcmutex',
    detail: '共享可变状态',
    insertText: 'std::sync::Arc::new(std::sync::Mutex::new(${1:value}))',
    doc: '跨线程共享可变数据的常见组合。'
  },
  {
    label: 'OnceLock 初始化',
    filterText: 'oncelock',
    detail: '一次性初始化',
    insertText: 'static ${1:CONFIG}: std::sync::OnceLock<${2:Type}> = std::sync::OnceLock::new();\n${1:CONFIG}.get_or_init(|| ${3:value});',
    doc: '线程安全的一次性全局初始化。'
  },
  {
    label: 'unsafe block',
    filterText: 'unsafe',
    detail: '不安全代码块',
    insertText: 'unsafe {\n\t$0\n}',
    doc: '必须用注释说明 unsafe 不变量。'
  },
  {
    label: 'const 常量',
    filterText: 'const',
    detail: '常量定义',
    insertText: 'const ${1:NAME}: ${2:Type} = ${3:value};',
    doc: '编译期常量。'
  },
  {
    label: 'static 静态变量',
    filterText: 'static',
    detail: '静态变量',
    insertText: 'static ${1:NAME}: ${2:Type} = ${3:value};',
    doc: '全局静态变量；可变需同步原语。'
  },
  {
    label: 'type 别名',
    filterText: 'type',
    detail: '类型别名',
    insertText: 'type ${1:Name} = ${2:Type};',
    doc: '类型别名。'
  },
  {
    label: 'macro_rules! 宏',
    filterText: 'macro',
    detail: '声明式宏',
    insertText: 'macro_rules! ${1:name} {\n\t(${2:pat}) => {\n\t\t$0\n\t};\n}',
    doc: '声明式宏定义。'
  },
  {
    label: 'Result<T, E> 别名',
    filterText: 'resultalias',
    detail: 'crate 级 Result 别名',
    insertText: 'pub type Result<T> = std::result::Result<T, ${1:Error}>;',
    doc: '常见错误处理别名。'
  },
  {
    label: 'unwrap 解包',
    filterText: 'unwrap',
    detail: '解包 Option/Result',
    insertText: '.unwrap()',
    doc: '值不存在或出错时 panic；生产代码优先考虑 `?` 或默认值。'
  }
];

module.exports = { SNIPPETS };

SNIPPETS.push(
  {
    label: 'impl Default 默认值',
    filterText: 'impldefault',
    detail: '实现 Default',
    insertText: 'impl Default for ${1:Type} {\n\tfn default() -> Self {\n\t\tSelf {\n\t\t\t$0\n\t\t}\n\t}\n}',
    doc: '为类型实现默认值。'
  },
  {
    label: 'impl From 转换',
    filterText: 'implfrom',
    detail: '实现 From',
    insertText: 'impl From<${1:Source}> for ${2:Target} {\n\tfn from(value: ${1:Source}) -> Self {\n\t\t$0\n\t}\n}',
    doc: '实现从另一种类型的转换。'
  },
  {
    label: 'impl Error 错误类型',
    filterText: 'implerror',
    detail: '实现 Error',
    insertText: 'impl std::fmt::Display for ${1:Error} {\n\tfn fmt(&self, f: &mut std::fmt::Formatter<\'_>) -> std::fmt::Result {\n\t\twrite!(f, "${2:{}}", self)\n\t}\n}\n\nimpl std::error::Error for ${1:Error} {}',
    doc: '为错误类型实现 Display + Error。'
  },
  {
    label: 'match 带守卫',
    filterText: 'matchguard',
    detail: 'match 守卫',
    insertText: 'match ${1:value} {\n\t${2:pattern} if ${3:condition} => ${4:expr},\n\t_ => $0,\n}',
    doc: '在模式后追加 `if` 守卫。'
  },
  {
    label: 'if let Ok',
    filterText: 'ifletok',
    detail: 'if let Ok 解构',
    insertText: 'if let Ok(${1:value}) = ${2:result} {\n\t$0\n}',
    doc: '只在 Result 为 Ok 时进入分支。'
  },
  {
    label: 'pub struct 公开结构体',
    filterText: 'pubstruct',
    detail: '公开结构体',
    insertText: 'pub struct ${1:Name} {\n\tpub ${2:field}: ${3:Type},\n}',
    doc: '字段公开的结构体。'
  },
  {
    label: '/// 文档注释',
    filterText: 'doc',
    detail: '文档注释',
    insertText: '/// ${1:说明}\n///\n/// # Examples\n///\n/// ```\n/// ${2:example}\n/// ```',
    doc: '生成带示例的文档注释。'
  },
  {
    label: 'for enumerate',
    filterText: 'forenumerate',
    detail: '带索引迭代',
    insertText: 'for (${1:index}, ${2:item}) in ${3:iter}.enumerate() {\n\t$0\n}',
    doc: '同时获取索引和元素。'
  }
);
