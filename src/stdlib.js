'use strict';

const { normalizeType } = require('./text');

/**
 * Curated Rust standard-library knowledge base.
 *
 * This is not a rustdoc dump: it focuses on the APIs people actually complete
 * in day-to-day Rust. Signatures are simplified but kept faithful enough for
 * hover, signature help and receiver-type inference.
 */

const m = (name, params, ret, doc) => ({
  name,
  params: params || [],
  ret: ret || '()',
  doc: doc || ''
});
const vm = (name, params, ret, doc) => m(name, ['&self', ...(params || [])], ret, doc);
const vmm = (name, params, ret, doc) => m(name, ['&mut self', ...(params || [])], ret, doc);
const cm = (name, params, ret, doc) => m(name, ['self', ...(params || [])], ret, doc);

const INT_METHODS = [
  vm('abs', [], 'Self', '绝对值；对最小值的 `abs` 会 panic，调试可用 `unsigned_abs`。'),
  vm('unsigned_abs', [], 'Self::Unsigned', '无符号绝对值（不会溢出）。'),
  vm('pow', ['exp: u32'], 'Self', '整数幂，溢出时 panic；debug 下检查。'),
  vm('checked_add', ['rhs: Self'], 'Option<Self>', '加法，溢出返回 `None`。'),
  vm('checked_sub', ['rhs: Self'], 'Option<Self>', '减法，溢出返回 `None`。'),
  vm('checked_mul', ['rhs: Self'], 'Option<Self>', '乘法，溢出返回 `None`。'),
  vm('checked_div', ['rhs: Self'], 'Option<Self>', '除法；除数为 0 或溢出返回 `None`。'),
  vm('checked_rem', ['rhs: Self'], 'Option<Self>', '取余；除数为 0 返回 `None`。'),
  vm('checked_neg', [], 'Option<Self>', '取负，溢出返回 `None`。'),
  vm('checked_abs', [], 'Option<Self>', '绝对值，溢出返回 `None`。'),
  vm('checked_pow', ['exp: u32'], 'Option<Self>', '幂运算，溢出返回 `None`。'),
  vm('checked_shl', ['rhs: u32'], 'Option<Self>', '左移，移位越界返回 `None`。'),
  vm('checked_shr', ['rhs: u32'], 'Option<Self>', '右移，移位越界返回 `None`。'),
  vm('wrapping_add', ['rhs: Self'], 'Self', '按位回绕加法。'),
  vm('wrapping_sub', ['rhs: Self'], 'Self', '按位回绕减法。'),
  vm('wrapping_mul', ['rhs: Self'], 'Self', '按位回绕乘法。'),
  vm('wrapping_div', ['rhs: Self'], 'Self', '按位回绕除法。'),
  vm('wrapping_neg', [], 'Self', '按位回绕取负。'),
  vm('wrapping_abs', [], 'Self', '按位回绕绝对值。'),
  vm('wrapping_pow', ['exp: u32'], 'Self', '按位回绕幂。'),
  vm('wrapping_shl', ['rhs: u32'], 'Self', '按位回绕左移。'),
  vm('wrapping_shr', ['rhs: u32'], 'Self', '按位回绕右移。'),
  vm('saturating_add', ['rhs: Self'], 'Self', '饱和加法（溢出取边界值）。'),
  vm('saturating_sub', ['rhs: Self'], 'Self', '饱和减法。'),
  vm('saturating_mul', ['rhs: Self'], 'Self', '饱和乘法。'),
  vm('saturating_div', ['rhs: Self'], 'Self', '饱和除法。'),
  vm('saturating_pow', ['exp: u32'], 'Self', '饱和幂。'),
  vm('overflowing_add', ['rhs: Self'], '(Self, bool)', '返回回绕结果及是否溢出。'),
  vm('overflowing_sub', ['rhs: Self'], '(Self, bool)', '返回回绕结果及是否下溢。'),
  vm('overflowing_mul', ['rhs: Self'], '(Self, bool)', '返回回绕结果及是否溢出。'),
  vm('overflowing_pow', ['exp: u32'], '(Self, bool)', '返回回绕幂及是否溢出。'),
  vm('div_euclid', ['rhs: Self'], 'Self', '欧几里得除法（余数非负）。'),
  vm('rem_euclid', ['rhs: Self'], 'Self', '欧几里得余数。'),
  vm('count_ones', [], 'u32', '二进制中 1 的个数。'),
  vm('count_zeros', [], 'u32', '二进制中 0 的个数。'),
  vm('leading_zeros', [], 'u32', '高位连续 0 的个数。'),
  vm('trailing_zeros', [], 'u32', '低位连续 0 的个数。'),
  vm('leading_ones', [], 'u32', '高位连续 1 的个数。'),
  vm('trailing_ones', [], 'u32', '低位连续 1 的个数。'),
  vm('rotate_left', ['n: u32'], 'Self', '循环左移。'),
  vm('rotate_right', ['n: u32'], 'Self', '循环右移。'),
  vm('swap_bytes', [], 'Self', '交换字节序。'),
  vm('to_be', [], 'Self', '转换为主机字节序（大端目标上为空操作）。'),
  vm('to_le', [], 'Self', '转换为小端。'),
  vm('to_be_bytes', [], '[u8; N]', '以大端字节数组表示。'),
  vm('to_le_bytes', [], '[u8; N]', '以小端字节数组表示。'),
  vm('to_ne_bytes', [], '[u8; N]', '以本机端序字节数组表示。'),
  vm('is_power_of_two', [], 'bool', '是否为 2 的幂（0 返回 false）。'),
  vm('next_power_of_two', [], 'Self', '返回大于等于自身的下一个 2 的幂。'),
  vm('ilog2', [], 'u32', '以 2 为底的对数（向下取整）。'),
  vm('ilog10', [], 'u32', '以 10 为底的对数（向下取整）。'),
  vm('midpoint', ['other: Self'], 'Self', '两数中点，避免溢出。'),
  vm('to_string', [], 'String', '十进制字符串（`ToString` 实现）。'),
  vm('parse', [], 'Result<Self, Self::Err>', '解析字符串；通常写作 `s.parse::<i32>()`。')
];

const INT_ASSOC = [
  m('MAX', [], 'Self', '该整数类型的最大值（关联常量）。'),
  m('MIN', [], 'Self', '该整数类型的最小值（关联常量）。'),
  m('BITS', [], 'u32', '位宽（关联常量）。'),
  m('from_str', ['src: &str'], 'Result<Self, ParseIntError>', '按十进制解析字符串。'),
  m('from_str_radix', ['src: &str', 'radix: u32'], 'Result<Self, ParseIntError>', '按指定进制解析。')
];

const FLOAT_METHODS = [
  vm('abs', [], 'Self', '绝对值。'),
  vm('signum', [], 'Self', '符号：1.0、-1.0 或 NaN。'),
  vm('copysign', ['sign: Self'], 'Self', '把符号复制为 `sign` 的符号。'),
  vm('is_nan', [], 'bool', '是否为 NaN。'),
  vm('is_infinite', [], 'bool', '是否为正/负无穷。'),
  vm('is_finite', [], 'bool', '是否为有限值。'),
  vm('is_normal', [], 'bool', '是否为规格化数。'),
  vm('is_sign_positive', [], 'bool', '符号位是否为正（+0.0 为 true）。'),
  vm('is_sign_negative', [], 'bool', '符号位是否为负（-0.0 为 true）。'),
  vm('sqrt', [], 'Self', '平方根。'),
  vm('cbrt', [], 'Self', '立方根。'),
  vm('recip', [], 'Self', '倒数。'),
  vm('powi', ['n: i32'], 'Self', '整数幂。'),
  vm('powf', ['n: Self'], 'Self', '浮点幂。'),
  vm('exp', [], 'Self', 'e^x。'),
  vm('exp2', [], 'Self', '2^x。'),
  vm('ln', [], 'Self', '自然对数。'),
  vm('ln_1p', [], 'Self', 'ln(1+x)，接近 0 时更精确。'),
  vm('log', ['base: Self'], 'Self', '任意底对数。'),
  vm('log2', [], 'Self', '以 2 为底。'),
  vm('log10', [], 'Self', '以 10 为底。'),
  vm('floor', [], 'Self', '向下取整。'),
  vm('ceil', [], 'Self', '向上取整。'),
  vm('round', [], 'Self', '四舍五入（远离零）。'),
  vm('trunc', [], 'Self', '截断小数部分。'),
  vm('fract', [], 'Self', '小数部分。'),
  vm('sin', [], 'Self', '正弦。'),
  vm('cos', [], 'Self', '余弦。'),
  vm('tan', [], 'Self', '正切。'),
  vm('asin', [], 'Self', '反正弦。'),
  vm('acos', [], 'Self', '反余弦。'),
  vm('atan', [], 'Self', '反正切。'),
  vm('atan2', ['other: Self'], 'Self', '四象限反正切。'),
  vm('sinh', [], 'Self', '双曲正弦。'),
  vm('cosh', [], 'Self', '双曲余弦。'),
  vm('tanh', [], 'Self', '双曲正切。'),
  vm('hypot', ['other: Self'], 'Self', '欧几里得范数 `sqrt(x²+y²)`。'),
  vm('mul_add', ['a: Self', 'b: Self'], 'Self', 'FMA：`self * a + b`，只舍入一次。'),
  vm('div_euclid', ['rhs: Self'], 'Self', '欧几里得除法。'),
  vm('rem_euclid', ['rhs: Self'], 'Self', '欧几里得余数。'),
  vm('clamp', ['min: Self', 'max: Self'], 'Self', '限制到 `[min, max]`。'),
  vm('to_degrees', [], 'Self', '弧度转角度。'),
  vm('to_radians', [], 'Self', '角度转弧度。'),
  vm('total_cmp', ['other: &Self'], 'Ordering', 'IEEE-754 全序比较（含 NaN）。'),
  vm('to_bits', [], 'u32', '按位表示（f64 为 u64）。'),
  m('from_bits', ['bits: u32'], 'Self', '从按位表示构造（f64 为 u64）。'),
  vm('to_string', [], 'String', '格式化字符串。')
];

const FLOAT_ASSOC = [
  m('NAN', [], 'Self', 'NaN 常量。'),
  m('INFINITY', [], 'Self', '正无穷。'),
  m('NEG_INFINITY', [], 'Self', '负无穷。'),
  m('MIN', [], 'Self', '最小有限值。'),
  m('MAX', [], 'Self', '最大有限值。'),
  m('EPSILON', [], 'Self', '机器精度。'),
  m('consts', [], 'Self', '数学常量模块（如 `f64::consts::PI`）。')
];

const STR_METHODS = [
  vm('len', [], 'usize', 'UTF-8 字节长度（不是字符数）。'),
  vm('is_empty', [], 'bool', '长度是否为 0。'),
  vm('is_char_boundary', ['index: usize'], 'bool', '该字节位置是否位于字符边界。'),
  vm('as_bytes', [], '&[u8]', 'UTF-8 字节切片。'),
  vm('as_ptr', [], '*const u8', '底层字节指针。'),
  vm('chars', [], 'Chars', '按 Unicode 标量值迭代。'),
  vm('char_indices', [], 'CharIndices', '迭代 `(字节索引, char)`。'),
  vm('bytes', [], 'Bytes', '按 UTF-8 字节迭代。'),
  vm('encode_utf16', [], 'EncodeUtf16', '按 UTF-16 码元迭代。'),
  vm('lines', [], 'Lines', '按行迭代（去掉行尾 `\\n` / `\\r\\n`）。'),
  vm('split', ['pat: impl Pattern'], 'Split', '按模式分割。'),
  vm('splitn', ['n: usize', 'pat: impl Pattern'], 'SplitN', '最多分割为 n 段。'),
  vm('rsplit', ['pat: impl Pattern'], 'RSplit', '从右向左分割。'),
  vm('rsplitn', ['n: usize', 'pat: impl Pattern'], 'RSplitN', '从右向左最多 n 段。'),
  vm('split_whitespace', [], 'SplitWhitespace', '按 Unicode 空白分割并忽略连续空白。'),
  vm('split_ascii_whitespace', [], 'SplitAsciiWhitespace', '按 ASCII 空白分割。'),
  vm('split_terminator', ['pat: impl Pattern'], 'SplitTerminator', '按模式分割，忽略末尾空段。'),
  vm('split_inclusive', ['pat: impl Pattern'], 'SplitInclusive', '分割结果保留分隔符。'),
  vm('trim', [], '&str', '去掉首尾 Unicode 空白。'),
  vm('trim_start', [], '&str', '去掉开头空白。'),
  vm('trim_end', [], '&str', '去掉结尾空白。'),
  vm('trim_matches', ['pat: impl Pattern'], '&str', '去掉首尾匹配的字符/模式。'),
  vm('trim_start_matches', ['pat: impl Pattern'], '&str', '去掉开头匹配。'),
  vm('trim_end_matches', ['pat: impl Pattern'], '&str', '去掉结尾匹配。'),
  vm('strip_prefix', ['prefix: impl Pattern'], 'Option<&str>', '去掉指定前缀，失败返回 `None`。'),
  vm('strip_suffix', ['suffix: impl Pattern'], 'Option<&str>', '去掉指定后缀。'),
  vm('is_ascii', [], 'bool', '是否全为 ASCII。'),
  vm('eq_ignore_ascii_case', ['other: &str'], 'bool', '忽略 ASCII 大小写比较。'),
  vm('to_ascii_lowercase', [], 'String', 'ASCII 小写副本。'),
  vm('to_ascii_uppercase', [], 'String', 'ASCII 大写副本。'),
  vm('to_lowercase', [], 'String', 'Unicode 小写副本。'),
  vm('to_uppercase', [], 'String', 'Unicode 大写副本。'),
  vm('escape_debug', [], 'EscapeDebug', '转义为可打印的调试形式。'),
  vm('escape_default', [], 'EscapeDefault', '按 Rust 字面量规则转义。'),
  vm('contains', ['pat: impl Pattern'], 'bool', '是否包含子串/模式。'),
  vm('starts_with', ['pat: impl Pattern'], 'bool', '是否以指定模式开头。'),
  vm('ends_with', ['pat: impl Pattern'], 'bool', '是否以指定模式结尾。'),
  vm('find', ['pat: impl Pattern'], 'Option<usize>', '查找首个匹配的字节索引。'),
  vm('rfind', ['pat: impl Pattern'], 'Option<usize>', '从右查找。'),
  vm('match_indices', ['pat: impl Pattern'], 'MatchIndices', '迭代所有匹配及位置。'),
  vm('matches', ['pat: impl Pattern'], 'Matches', '迭代所有匹配的子串。'),
  vm('replace', ['from: impl Pattern', 'to: &str'], 'String', '替换所有匹配。'),
  vm('replacen', ['from: impl Pattern', 'to: &str', 'count: usize'], 'String', '最多替换 count 次。'),
  vm('get', ['range: impl RangeBounds<usize>'], 'Option<&str>', '按字节范围取子串，边界非法返回 `None`。'),
  vm('get_unchecked', ['range: impl RangeBounds<usize>'], '&str', '不检查边界的子串（unsafe）。'),
  vm('repeat', ['n: usize'], 'String', '重复 n 次。'),
  vm('to_owned', [], 'String', '复制为 `String`。'),
  vm('to_string', [], 'String', '转换为 `String`。'),
  vm('parse', ['type: T'], 'Result<T, T::Err>', '解析为指定类型：`"42".parse::<i32>()`。'),
  m('from_utf8', ['bytes: &[u8]'], 'Result<&str, Utf8Error>', '校验并转换 UTF-8 字节；关联函数 `str::from_utf8`。'),
  m('from_utf8_mut', ['bytes: &mut [u8]'], 'Result<&mut str, Utf8Error>', '可变版本 `str::from_utf8_mut`。'),
  m('from_utf8_unchecked', ['bytes: &[u8]'], '&str', '跳过校验（unsafe 关联函数）。')
];

const STRING_METHODS = [
  m('new', [], 'String', '创建空字符串。'),
  m('with_capacity', ['capacity: usize'], 'String', '预分配容量的空字符串。'),
  m('from', ['value: impl Into<String>'], 'String', '从 `&str` / `String` 等构造。'),
  m('from_utf8', ['bytes: Vec<u8>'], 'Result<String, FromUtf8Error>', '从字节向量构造并校验 UTF-8。'),
  m('from_utf8_lossy', ['bytes: &[u8]'], 'Cow<str>', '非法 UTF-8 用 U+FFFD 替换。'),
  m('from_utf16', ['v: &[u16]'], 'Result<String, FromUtf16Error>', '从 UTF-16 构造。'),
  m('from_utf16_lossy', ['v: &[u16]'], 'String', '从 UTF-16 构造并替换非法序列。'),
  vmm('push', ['ch: char'], '()', '追加一个 `char`。'),
  vmm('push_str', ['string: &str'], '()', '追加一个字符串切片。'),
  vm('pop', [], 'Option<char>', '移除并返回最后一个字符。'),
  vm('as_str', [], '&str', '借用为 `&str`。'),
  vm('as_mut_str', [], '&mut str', '可变借用为 `&mut str`。'),
  vm('as_bytes', [], '&[u8]', 'UTF-8 字节切片。'),
  vm('len', [], 'usize', '字节长度。'),
  vm('is_empty', [], 'bool', '是否为空。'),
  vm('capacity', [], 'usize', '当前分配容量（字节）。'),
  vmm('reserve', ['additional: usize'], '()', '预留至少 additional 字节。'),
  vmm('reserve_exact', ['additional: usize'], '()', '精确预留。'),
  vmm('shrink_to_fit', [], '()', '收缩到实际长度。'),
  vmm('shrink_to', ['min_capacity: usize'], '()', '收缩到至少 min_capacity。'),
  vmm('clear', [], '()', '清空，保留容量。'),
  vmm('truncate', ['new_len: usize'], '()', '截断到指定字节长度（必须在字符边界）。'),
  vmm('insert', ['idx: usize', 'ch: char'], '()', '在字节索引处插入字符。'),
  vmm('insert_str', ['idx: usize', 'string: &str'], '()', '在字节索引处插入字符串。'),
  vm('remove', ['idx: usize'], 'char', '移除并返回指定字节位置的字符。'),
  vmm('replace_range', ['range: impl RangeBounds<usize>', 'replace_with: &str'], '()', '替换字节范围。'),
  vm('drain', ['range: impl RangeBounds<usize>'], 'Drain', '删除范围并返回迭代器。'),
  vm('split_off', ['at: usize'], 'String', '在指定字节位置拆分，返回后半部分。'),
  vmm('retain', ['f: impl FnMut(char) -> bool'], '()', '保留满足条件的字符。'),
  vmm('extend', ['iter: impl IntoIterator<Item = char>'], '()', '追加字符迭代器。'),
  vmm('extend_from_within', ['src: impl RangeBounds<usize>'], '()', '把自身的范围复制到末尾。'),
  vm('into_bytes', [], 'Vec<u8>', '转换为字节向量。'),
  vm('into_boxed_str', [], 'Box<str>', '转换为 boxed 字符串切片。'),
  vmm('leak', [], '&mut str', '泄漏为 `\'static` 可变切片。'),
  vm('chars', [], 'Chars', '字符迭代（经 Deref 到 str）。'),
  vm('trim', [], '&str', '去除首尾空白（经 Deref 到 str）。'),
  vm('split', ['pat: impl Pattern'], 'Split', '分割（经 Deref 到 str）。'),
  vm('contains', ['pat: impl Pattern'], 'bool', '包含子串（经 Deref 到 str）。'),
  vm('starts_with', ['pat: impl Pattern'], 'bool', '前缀判断。'),
  vm('ends_with', ['pat: impl Pattern'], 'bool', '后缀判断。'),
  vm('to_lowercase', [], 'String', 'Unicode 小写副本。'),
  vm('to_uppercase', [], 'String', 'Unicode 大写副本。'),
  vm('parse', [], 'Result<T, T::Err>', '解析为指定类型。')
];

const VEC_METHODS = [
  m('new', [], 'Vec<T>', '创建空 Vec。'),
  m('with_capacity', ['capacity: usize'], 'Vec<T>', '预分配容量。'),
  m('from', ['slice: &[T]'], 'Vec<T>', '从切片复制构造（`From<&[T]>`）。'),
  m('from_raw_parts', ['ptr: *mut T', 'length: usize', 'capacity: usize'], 'Vec<T>', '从裸指针构造（unsafe）。'),
  m('from_iter', ['iter: impl IntoIterator<Item = T>'], 'Vec<T>', '从迭代器收集。'),
  vmm('push', ['value: T'], '()', '追加元素。'),
  vm('pop', [], 'Option<T>', '移除并返回最后一个元素。'),
  vmm('append', ['other: &mut Vec<T>'], '()', '把另一个 Vec 的所有元素移入自身。'),
  vmm('insert', ['index: usize', 'element: T'], '()', '在索引处插入。'),
  vm('remove', ['index: usize'], 'T', '移除并返回索引处的元素（后续元素左移）。'),
  vm('swap_remove', ['index: usize'], 'T', 'O(1) 移除：把最后一个元素换到该位置。'),
  vmm('retain', ['f: impl FnMut(&T) -> bool'], '()', '保留满足条件的元素。'),
  vmm('retain_mut', ['f: impl FnMut(&mut T) -> bool'], '()', '带可变引用的 retain。'),
  vmm('dedup', [], '()', '删除连续重复元素（需 `T: PartialEq`）。'),
  vmm('dedup_by_key', ['f: impl FnMut(&mut T) -> K'], '()', '按 key 删除连续重复。'),
  vmm('dedup_by', ['same_bucket: impl FnMut(&mut T, &mut T) -> bool'], '()', '自定义连续去重。'),
  vmm('truncate', ['len: usize'], '()', '截断到 len。'),
  vmm('clear', [], '()', '清空，保留容量。'),
  vmm('resize', ['new_len: usize', 'value: T'], '()', '调整长度，新增元素用 value 填充。'),
  vmm('resize_with', ['new_len: usize', 'f: impl FnMut() -> T'], '()', '调整长度并生成新元素。'),
  vmm('extend_from_slice', ['other: &[T]'], '()', '追加切片副本。'),
  vmm('extend_from_within', ['src: impl RangeBounds<usize>'], '()', '复制自身范围到末尾。'),
  vm('split_off', ['at: usize'], 'Vec<T>', '在索引处拆分，返回后半部分。'),
  vm('len', [], 'usize', '元素个数。'),
  vm('is_empty', [], 'bool', '是否为空。'),
  vm('capacity', [], 'usize', '当前容量。'),
  vmm('reserve', ['additional: usize'], '()', '预留容量。'),
  vmm('reserve_exact', ['additional: usize'], '()', '精确预留容量。'),
  vmm('shrink_to_fit', [], '()', '收缩到长度。'),
  vmm('shrink_to', ['min_capacity: usize'], '()', '收缩到至少 min_capacity。'),
  vm('as_slice', [], '&[T]', '借用为切片。'),
  vm('as_mut_slice', [], '&mut [T]', '可变借用为切片。'),
  vm('as_ptr', [], '*const T', '裸指针。'),
  vm('as_mut_ptr', [], '*mut T', '可变裸指针。'),
  vmm('set_len', ['new_len: usize'], '()', '直接设置长度（unsafe）。'),
  vm('get', ['index: usize'], 'Option<&T>', '带边界检查的索引。'),
  vm('get_mut', ['index: usize'], 'Option<&mut T>', '可变索引。'),
  vm('first', [], 'Option<&T>', '首个元素。'),
  vm('first_mut', [], 'Option<&mut T>', '可变首元素。'),
  vm('last', [], 'Option<&T>', '最后一个元素。'),
  vm('last_mut', [], 'Option<&mut T>', '可变尾元素。'),
  vm('iter', [], 'Iterator<Item = &T>', '不可变迭代器。'),
  vm('iter_mut', [], 'Iterator<Item = &mut T>', '可变迭代器。'),
  vm('into_iter', [], 'Iterator<Item = T>', '消耗式迭代器。'),
  vm('drain', ['range: impl RangeBounds<usize>'], 'Drain<T>', '删除范围并迭代。'),
  vm('splice', ['range: impl RangeBounds<usize>', 'replace_with: impl IntoIterator<Item = T>'], 'Splice<T>', '范围替换并返回被移除元素的迭代器。'),
  vm('contains', ['x: &T'], 'bool', '是否包含元素（`T: PartialEq`）。'),
  vm('starts_with', ['needle: &[T]'], 'bool', '是否以给定切片开头。'),
  vm('ends_with', ['needle: &[T]'], 'bool', '是否以给定切片结尾。'),
  vm('binary_search', ['x: &T'], 'Result<usize, usize>', '二分查找（需已排序）。'),
  vm('binary_search_by', ['f: impl FnMut(&T) -> Ordering'], 'Result<usize, usize>', '自定义比较的二分查找。'),
  vm('binary_search_by_key', ['b: &B', 'f: impl FnMut(&T) -> B'], 'Result<usize, usize>', '按 key 二分查找。'),
  vmm('sort', [], '()', '稳定排序（`T: Ord`）。'),
  vmm('sort_by', ['compare: impl FnMut(&T, &T) -> Ordering'], '()', '自定义稳定排序。'),
  vmm('sort_by_key', ['f: impl FnMut(&T) -> K'], '()', '按 key 稳定排序。'),
  vmm('sort_unstable', [], '()', '不稳定排序，通常更快。'),
  vmm('sort_unstable_by', ['compare: impl FnMut(&T, &T) -> Ordering'], '()', '不稳定自定义排序。'),
  vmm('sort_unstable_by_key', ['f: impl FnMut(&T) -> K'], '()', '不稳定按 key 排序。'),
  vmm('reverse', [], '()', '原地反转。'),
  vmm('rotate_left', ['mid: usize'], '()', '原地左旋。'),
  vmm('rotate_right', ['mid: usize'], '()', '原地右旋。'),
  vm('windows', ['size: usize'], 'Windows<T>', '滑动窗口迭代器。'),
  vm('chunks', ['chunk_size: usize'], 'Chunks<T>', '分块迭代器。'),
  vm('chunks_mut', ['chunk_size: usize'], 'ChunksMut<T>', '可变分块迭代器。'),
  vm('chunks_exact', ['chunk_size: usize'], 'ChunksExact<T>', '精确分块。'),
  vm('rchunks', ['chunk_size: usize'], 'RChunks<T>', '从右向左分块。'),
  vm('split_at', ['mid: usize'], '(&[T], &[T])', '在索引处拆分（指向同一缓冲区）。'),
  vm('split_at_mut', ['mid: usize'], '(&mut [T], &mut [T])', '可变拆分。'),
  vm('concat', [], 'Vec<T>', '拼接切片序列（`T: Clone`）。'),
  vm('join', ['sep: &T'], 'Vec<T>', '用分隔符连接。'),
  vm('repeat', ['n: usize'], 'Vec<T>', '重复 n 次。'),
  vm('swap', ['a: usize', 'b: usize'], '()', '交换两个元素。'),
  vmm('fill', ['value: T'], '()', '填充所有元素。'),
  vm('clone', [], 'Vec<T>', '克隆。'),
  vm('into_raw_parts', [], '(*mut T, usize, usize)', '拆成裸指针、长度、容量（nightly）。'),
  vm('leak', [], '&mut [T]', '泄漏为 `\'static` 可变切片。')
];

const OPTION_METHODS = [
  m('Some', ['value: T'], 'Option<T>', '构造有值变体。'),
  m('None', [], 'Option<T>', '空值变体。'),
  vm('is_some', [], 'bool', '是否为 `Some`。'),
  vm('is_none', [], 'bool', '是否为 `None`。'),
  vm('is_some_and', ['f: impl FnOnce(T) -> bool'], 'bool', '有值时执行谓词。'),
  vm('is_none_or', ['f: impl FnOnce(T) -> bool'], 'bool', '无值或谓词为真。'),
  vm('as_ref', [], 'Option<&T>', '借用内部值。'),
  vm('as_mut', [], 'Option<&mut T>', '可变借用内部值。'),
  vm('as_deref', [], 'Option<&T::Target>', '借用并解引用（如 `Option<String>` → `Option<&str>`）。'),
  vm('as_deref_mut', [], 'Option<&mut T::Target>', '可变解引用借用。'),
  cm('expect', ['msg: &str'], 'T', '有值时返回，否则 panic 并输出 msg。'),
  cm('unwrap', [], 'T', '有值时返回，否则 panic。'),
  cm('unwrap_or', ['default: T'], 'T', '有值时返回，否则返回 default。'),
  cm('unwrap_or_default', [], 'T', '有值时返回，否则 `T::default()`。'),
  cm('unwrap_or_else', ['f: impl FnOnce() -> T'], 'T', '有值时返回，否则调用 f。'),
  cm('map', ['f: impl FnOnce(T) -> U'], 'Option<U>', '映射内部值。'),
  cm('map_or', ['default: U', 'f: impl FnOnce(T) -> U'], 'U', '映射或返回默认值。'),
  cm('map_or_else', ['default: impl FnOnce() -> U', 'f: impl FnOnce(T) -> U'], 'U', '映射或惰性默认值。'),
  cm('ok_or', ['err: E'], 'Result<T, E>', '转换为 Result。'),
  cm('ok_or_else', ['err: impl FnOnce() -> E'], 'Result<T, E>', '惰性错误转换。'),
  cm('filter', ['predicate: impl FnOnce(&T) -> bool'], 'Option<T>', '保留满足条件的值。'),
  cm('or', ['optb: Option<T>'], 'Option<T>', '自身有值则返回自身，否则返回 optb。'),
  cm('or_else', ['f: impl FnOnce() -> Option<T>'], 'Option<T>', '惰性替代。'),
  cm('xor', ['optb: Option<T>'], 'Option<T>', '恰好一个为 Some 时返回该值。'),
  cm('zip', ['other: Option<U>'], 'Option<(T, U)>', '两个都有值时组成元组。'),
  cm('zip_with', ['other: Option<U>', 'f: impl FnOnce(T, U) -> R'], 'Option<R>', '两个都有值时组合。'),
  cm('flatten', [], 'Option<T::Item>', '展平嵌套 Option。'),
  cm('transpose', [], 'Result<Option<T>, E>', '`Option<Result<T,E>>` → `Result<Option<T>,E>`。'),
  vmm('take', [], 'Option<T>', '取出值，把自身置为 None。'),
  vmm('replace', ['value: T'], 'Option<T>', '替换并返回旧值。'),
  vmm('get_or_insert', ['value: T'], '&mut T', '无值时插入。'),
  vmm('get_or_insert_with', ['f: impl FnOnce() -> T'], '&mut T', '惰性插入。'),
  vmm('insert', ['value: T'], '&mut T', '插入并返回可变引用。'),
  vm('iter', [], 'Iterator<Item = &T>', '迭代 0 或 1 个元素。'),
  vm('cloned', [], 'Option<T>', '克隆内部值（`T: Clone`）。'),
  vm('copied', [], 'Option<T>', '复制内部值（`T: Copy`）。'),
  vm('as_slice', [], '&[T]', '借用为切片（nightly）。')
];

const RESULT_METHODS = [
  m('Ok', ['value: T'], 'Result<T, E>', '成功变体。'),
  m('Err', ['error: E'], 'Result<T, E>', '错误变体。'),
  vm('is_ok', [], 'bool', '是否为 Ok。'),
  vm('is_err', [], 'bool', '是否为 Err。'),
  vm('is_ok_and', ['f: impl FnOnce(T) -> bool'], 'bool', 'Ok 时执行谓词。'),
  vm('is_err_and', ['f: impl FnOnce(E) -> bool'], 'bool', 'Err 时执行谓词。'),
  vm('ok', [], 'Option<T>', '转换为 Option，丢弃错误。'),
  vm('err', [], 'Option<E>', '错误转为 Option。'),
  vm('as_ref', [], 'Result<&T, &E>', '借用内部值。'),
  vm('as_mut', [], 'Result<&mut T, &mut E>', '可变借用。'),
  cm('expect', ['msg: &str'], 'T', 'Ok 时返回，否则 panic。'),
  cm('unwrap', [], 'T', 'Ok 时返回，否则 panic（要求 E: Debug）。'),
  cm('expect_err', ['msg: &str'], 'E', 'Err 时返回，否则 panic。'),
  cm('unwrap_err', [], 'E', 'Err 时返回，否则 panic。'),
  cm('unwrap_or', ['default: T'], 'T', 'Ok 时返回值，否则默认值。'),
  cm('unwrap_or_default', [], 'T', 'Ok 时返回值，否则默认值。'),
  cm('unwrap_or_else', ['f: impl FnOnce(E) -> T'], 'T', '惰性默认值。'),
  cm('map', ['f: impl FnOnce(T) -> U'], 'Result<U, E>', '映射成功值。'),
  cm('map_err', ['f: impl FnOnce(E) -> F'], 'Result<T, F>', '映射错误值。'),
  cm('map_or', ['default: U', 'f: impl FnOnce(T) -> U'], 'U', '映射或默认值。'),
  cm('map_or_else', ['default: impl FnOnce(E) -> U', 'f: impl FnOnce(T) -> U'], 'U', '两侧惰性映射。'),
  cm('and', ['res: Result<U, E>'], 'Result<U, E>', 'Ok 时返回 res，否则保留自身错误。'),
  cm('and_then', ['f: impl FnOnce(T) -> Result<U, E>'], 'Result<U, E>', '链式成功操作。'),
  cm('or', ['res: Result<T, F>'], 'Result<T, F>', 'Err 时返回 res。'),
  cm('or_else', ['f: impl FnOnce(E) -> Result<T, F>'], 'Result<T, F>', '惰性错误恢复。'),
  cm('flatten', [], 'Result<T::Ok, T::Error>', '展平嵌套 Result。'),
  cm('transpose', [], 'Option<Result<T, E>>', '`Result<Option<T>,E>` → `Option<Result<T,E>>`。'),
  cm('inspect', ['f: impl FnOnce(&T)'], 'Result<T, E>', '观察成功值。'),
  cm('inspect_err', ['f: impl FnOnce(&E)'], 'Result<T, E>', '观察错误值。'),
  vm('iter', [], 'Iterator<Item = &T>', '迭代成功值（0 或 1 个）。')
];

const HASHMAP_METHODS = [
  m('new', [], 'HashMap<K, V>', '创建空 HashMap。'),
  m('with_capacity', ['capacity: usize'], 'HashMap<K, V>', '预分配容量。'),
  m('with_hasher', ['hash_builder: S'], 'HashMap<K, V, S>', '指定 hasher。'),
  m('with_capacity_and_hasher', ['capacity: usize', 'hash_builder: S'], 'HashMap<K, V, S>', '指定容量与 hasher。'),
  vmm('insert', ['key: K', 'value: V'], 'Option<V>', '插入键值，返回旧值。'),
  vm('get', ['key: &Q'], 'Option<&V>', '按键取值的引用。'),
  vm('get_mut', ['key: &Q'], 'Option<&mut V>', '按键取可变引用。'),
  vm('get_key_value', ['key: &Q'], 'Option<(&K, &V)>', '同时获取键和值。'),
  vm('contains_key', ['key: &Q'], 'bool', '是否包含键。'),
  vm('remove', ['key: &Q'], 'Option<V>', '删除并返回旧值。'),
  vm('remove_entry', ['key: &Q'], 'Option<(K, V)>', '删除并返回键值对。'),
  vmm('entry', ['key: K'], 'Entry<K, V>', '获取 Entry，用于 `or_insert` 等操作。'),
  vmm('retain', ['f: impl FnMut(&K, &mut V) -> bool'], '()', '保留满足条件的键值。'),
  vmm('clear', [], '()', '清空。'),
  vm('len', [], 'usize', '键值对数量。'),
  vm('is_empty', [], 'bool', '是否为空。'),
  vm('capacity', [], 'usize', '容量。'),
  vmm('reserve', ['additional: usize'], '()', '预留容量。'),
  vmm('shrink_to_fit', [], '()', '收缩到实际大小。'),
  vm('keys', [], 'Keys<K, V>', '键迭代器。'),
  vm('values', [], 'Values<K, V>', '值迭代器。'),
  vm('values_mut', [], 'ValuesMut<K, V>', '可变值迭代器。'),
  vm('iter', [], 'Iter<K, V>', '键值对迭代器。'),
  vm('iter_mut', [], 'IterMut<K, V>', '可变键值对迭代器。'),
  vm('into_iter', [], 'IntoIter<K, V>', '消耗式迭代器。'),
  vm('drain', [], 'Drain<K, V>', '清空并迭代。'),
  vmm('extend', ['iter: impl IntoIterator<Item = (K, V)>'], '()', '批量插入。'),
  vm('hasher', [], '&S', '获取 hasher。'),
  vm('clone', [], 'HashMap<K, V>', '克隆（要求 K、V: Clone）。')
];

const ENTRY_METHODS = [
  m('or_insert', ['default: V'], '&mut V', '键不存在时插入默认值并返回可变引用。'),
  m('or_insert_with', ['f: impl FnOnce() -> V'], '&mut V', '惰性插入。'),
  m('or_default', [], '&mut V', '不存在时插入 `V::default()`。'),
  m('and_modify', ['f: impl FnOnce(&mut V)'], 'Entry<K, V>', '存在时修改值，链式调用。'),
  m('key', [], '&K', '获取键。')
];

const HASHSET_METHODS = [
  m('new', [], 'HashSet<T>', '创建空 HashSet。'),
  m('with_capacity', ['capacity: usize'], 'HashSet<T>', '预分配容量。'),
  vmm('insert', ['value: T'], 'bool', '插入，返回是否为新元素。'),
  vm('get', ['value: &Q'], 'Option<&T>', '获取等值元素的引用。'),
  vm('contains', ['value: &Q'], 'bool', '是否包含。'),
  vm('remove', ['value: &Q'], 'bool', '删除，返回是否存在。'),
  vm('take', ['value: &Q'], 'Option<T>', '删除并返回元素。'),
  vmm('replace', ['value: T'], 'Option<T>', '替换等值元素。'),
  vm('iter', [], 'Iter<T>', '迭代器。'),
  vm('len', [], 'usize', '元素个数。'),
  vm('is_empty', [], 'bool', '是否为空。'),
  vmm('clear', [], '()', '清空。'),
  vmm('reserve', ['additional: usize'], '()', '预留容量。'),
  vmm('shrink_to_fit', [], '()', '收缩容量。'),
  vmm('retain', ['f: impl FnMut(&T) -> bool'], '()', '保留满足条件的元素。'),
  vm('difference', ['other: &HashSet<T>'], 'Difference<T>', '差集迭代器。'),
  vm('intersection', ['other: &HashSet<T>'], 'Intersection<T>', '交集迭代器。'),
  vm('union', ['other: &HashSet<T>'], 'Union<T>', '并集迭代器。'),
  vm('symmetric_difference', ['other: &HashSet<T>'], 'SymmetricDifference<T>', '对称差集。'),
  vm('is_subset', ['other: &HashSet<T>'], 'bool', '是否为子集。'),
  vm('is_superset', ['other: &HashSet<T>'], 'bool', '是否为超集。'),
  vm('is_disjoint', ['other: &HashSet<T>'], 'bool', '是否不相交。'),
  vm('drain', [], 'Drain<T>', '清空并迭代。'),
  vmm('extend', ['iter: impl IntoIterator<Item = T>'], '()', '批量插入。'),
  vm('clone', [], 'HashSet<T>', '克隆。')
];

const BTREEMAP_METHODS = [
  m('new', [], 'BTreeMap<K, V>', '创建空 BTreeMap。'),
  vmm('insert', ['key: K', 'value: V'], 'Option<V>', '插入并返回旧值。'),
  vm('get', ['key: &Q'], 'Option<&V>', '按键取值。'),
  vm('get_mut', ['key: &Q'], 'Option<&mut V>', '可变取值。'),
  vm('get_key_value', ['key: &Q'], 'Option<(&K, &V)>', '获取键值。'),
  vm('contains_key', ['key: &Q'], 'bool', '是否包含键。'),
  vm('remove', ['key: &Q'], 'Option<V>', '删除并返回旧值。'),
  vm('remove_entry', ['key: &Q'], 'Option<(K, V)>', '删除并返回键值对。'),
  vmm('entry', ['key: K'], 'Entry<K, V>', '获取 Entry。'),
  vm('range', ['range: impl RangeBounds<K>'], 'Range<K, V>', '按范围迭代。'),
  vm('range_mut', ['range: impl RangeBounds<K>'], 'RangeMut<K, V>', '可变范围迭代。'),
  vm('keys', [], 'Keys<K, V>', '键迭代器。'),
  vm('values', [], 'Values<K, V>', '值迭代器。'),
  vm('values_mut', [], 'ValuesMut<K, V>', '可变值迭代器。'),
  vm('iter', [], 'Iter<K, V>', '键值迭代器。'),
  vm('iter_mut', [], 'IterMut<K, V>', '可变键值迭代器。'),
  vm('into_iter', [], 'IntoIter<K, V>', '消耗式迭代器。'),
  vm('len', [], 'usize', '元素个数。'),
  vm('is_empty', [], 'bool', '是否为空。'),
  vmm('clear', [], '()', '清空。'),
  vmm('retain', ['f: impl FnMut(&K, &mut V) -> bool'], '()', '保留满足条件的键值。'),
  vm('first_key_value', [], 'Option<(&K, &V)>', '最小键值对。'),
  vm('last_key_value', [], 'Option<(&K, &V)>', '最大键值对。'),
  vm('pop_first', [], 'Option<(K, V)>', '移除并返回最小键值对。'),
  vm('pop_last', [], 'Option<(K, V)>', '移除并返回最大键值对。'),
  vm('append', ['other: &mut BTreeMap<K, V>'], '()', '合并另一个 map。'),
  vmm('extend', ['iter: impl IntoIterator<Item = (K, V)>'], '()', '批量插入。'),
  vm('clone', [], 'BTreeMap<K, V>', '克隆。')
];

const BTREESET_METHODS = [
  m('new', [], 'BTreeSet<T>', '创建空 BTreeSet。'),
  vmm('insert', ['value: T'], 'bool', '插入，返回是否为新元素。'),
  vm('get', ['value: &Q'], 'Option<&T>', '获取等值元素。'),
  vm('contains', ['value: &Q'], 'bool', '是否包含。'),
  vm('remove', ['value: &Q'], 'bool', '删除。'),
  vm('take', ['value: &Q'], 'Option<T>', '删除并返回元素。'),
  vmm('replace', ['value: T'], 'Option<T>', '替换等值元素。'),
  vm('range', ['range: impl RangeBounds<T>'], 'Range<T>', '范围迭代。'),
  vm('iter', [], 'Iter<T>', '迭代器。'),
  vm('len', [], 'usize', '元素个数。'),
  vm('is_empty', [], 'bool', '是否为空。'),
  vmm('clear', [], '()', '清空。'),
  vmm('retain', ['f: impl FnMut(&T) -> bool'], '()', '保留满足条件的元素。'),
  vm('first', [], 'Option<&T>', '最小元素。'),
  vm('last', [], 'Option<&T>', '最大元素。'),
  vm('pop_first', [], 'Option<T>', '移除最小元素。'),
  vm('pop_last', [], 'Option<T>', '移除最大元素。'),
  vm('difference', ['other: &BTreeSet<T>'], 'Difference<T>', '差集。'),
  vm('intersection', ['other: &BTreeSet<T>'], 'Intersection<T>', '交集。'),
  vm('union', ['other: &BTreeSet<T>'], 'Union<T>', '并集。'),
  vm('symmetric_difference', ['other: &BTreeSet<T>'], 'SymmetricDifference<T>', '对称差。'),
  vm('is_subset', ['other: &BTreeSet<T>'], 'bool', '子集判断。'),
  vm('is_superset', ['other: &BTreeSet<T>'], 'bool', '超集判断。'),
  vm('is_disjoint', ['other: &BTreeSet<T>'], 'bool', '不相交判断。'),
  vmm('extend', ['iter: impl IntoIterator<Item = T>'], '()', '批量插入。'),
  vm('clone', [], 'BTreeSet<T>', '克隆。')
];

const VECDEQUE_METHODS = [
  m('new', [], 'VecDeque<T>', '创建空双端队列。'),
  m('with_capacity', ['capacity: usize'], 'VecDeque<T>', '预分配容量。'),
  vmm('push_back', ['value: T'], '()', '尾部入队。'),
  vmm('push_front', ['value: T'], '()', '头部入队。'),
  vm('pop_back', [], 'Option<T>', '尾部出队。'),
  vm('pop_front', [], 'Option<T>', '头部出队。'),
  vm('front', [], 'Option<&T>', '头部元素。'),
  vm('back', [], 'Option<&T>', '尾部元素。'),
  vm('front_mut', [], 'Option<&mut T>', '可变头元素。'),
  vm('back_mut', [], 'Option<&mut T>', '可变尾元素。'),
  vm('get', ['index: usize'], 'Option<&T>', '按索引访问。'),
  vm('get_mut', ['index: usize'], 'Option<&mut T>', '可变索引访问。'),
  vmm('insert', ['index: usize', 'value: T'], '()', '在索引处插入。'),
  vm('remove', ['index: usize'], 'Option<T>', '移除索引处元素。'),
  vmm('swap', ['i: usize', 'j: usize'], '()', '交换元素。'),
  vm('len', [], 'usize', '元素个数。'),
  vm('is_empty', [], 'bool', '是否为空。'),
  vm('capacity', [], 'usize', '容量。'),
  vmm('clear', [], '()', '清空。'),
  vm('iter', [], 'Iter<T>', '迭代器。'),
  vm('iter_mut', [], 'IterMut<T>', '可变迭代器。'),
  vm('into_iter', [], 'IntoIter<T>', '消耗式迭代器。'),
  vm('range', ['range: impl RangeBounds<usize>'], 'Range<T>', '范围迭代。'),
  vmm('resize', ['new_len: usize', 'value: T'], '()', '调整长度。'),
  vmm('resize_with', ['new_len: usize', 'f: impl FnMut() -> T'], '()', '调整长度并生成值。'),
  vmm('truncate', ['len: usize'], '()', '截断。'),
  vm('drain', ['range: impl RangeBounds<usize>'], 'Drain<T>', '删除范围并迭代。'),
  vmm('rotate_left', ['mid: usize'], '()', '左旋。'),
  vmm('rotate_right', ['mid: usize'], '()', '右旋。'),
  vm('make_contiguous', [], '&mut [T]', '整理为连续切片。'),
  vm('as_slices', [], '(&[T], &[T])', '两段切片视图。'),
  vm('as_mut_slices', [], '(&mut [T], &mut [T])', '可变两段视图。'),
  vm('contains', ['x: &T'], 'bool', '是否包含。'),
  vmm('extend', ['iter: impl IntoIterator<Item = T>'], '()', '批量追加。'),
  vmm('append', ['other: &mut VecDeque<T>'], '()', '合并另一个队列。'),
  vm('split_off', ['at: usize'], 'VecDeque<T>', '在索引处拆分。'),
  vmm('reserve', ['additional: usize'], '()', '预留容量。'),
  vmm('shrink_to_fit', [], '()', '收缩容量。')
];

const BINARYHEAP_METHODS = [
  m('new', [], 'BinaryHeap<T>', '创建空最大堆。'),
  m('with_capacity', ['capacity: usize'], 'BinaryHeap<T>', '预分配容量。'),
  vmm('push', ['item: T'], '()', '插入元素。'),
  vm('pop', [], 'Option<T>', '弹出最大元素。'),
  vm('peek', [], 'Option<&T>', '查看最大元素。'),
  vm('peek_mut', [], 'Option<PeekMut<T>>', '可变查看，可配合 `sift` 调整。'),
  vm('into_sorted_vec', [], 'Vec<T>', '按升序返回元素。'),
  vm('into_vec', [], 'Vec<T>', '返回底层 Vec（堆序）。'),
  vm('len', [], 'usize', '元素个数。'),
  vm('is_empty', [], 'bool', '是否为空。'),
  vm('capacity', [], 'usize', '容量。'),
  vmm('clear', [], '()', '清空。'),
  vmm('append', ['other: &mut BinaryHeap<T>'], '()', '合并。'),
  vm('drain', [], 'Drain<T>', '清空并迭代。'),
  vmm('retain', ['f: impl FnMut(&T) -> bool'], '()', '保留满足条件的元素。'),
  vmm('reserve', ['additional: usize'], '()', '预留容量。'),
  vmm('shrink_to_fit', [], '()', '收缩容量。')
];

const SLICE_METHODS = [
  vm('len', [], 'usize', '元素个数。'),
  vm('is_empty', [], 'bool', '是否为空。'),
  vm('first', [], 'Option<&T>', '首元素。'),
  vm('first_mut', [], 'Option<&mut T>', '可变首元素。'),
  vm('last', [], 'Option<&T>', '尾元素。'),
  vm('last_mut', [], 'Option<&mut T>', '可变尾元素。'),
  vm('get', ['index: usize'], 'Option<&T>', '带边界检查索引。'),
  vm('get_mut', ['index: usize'], 'Option<&mut T>', '可变索引。'),
  vm('get_unchecked', ['index: usize'], '&T', '不检查索引（unsafe）。'),
  vm('split_at', ['mid: usize'], '(&[T], &[T])', '在索引处拆分。'),
  vm('split_at_mut', ['mid: usize'], '(&mut [T], &mut [T])', '可变拆分。'),
  vm('split_first', [], 'Option<(&T, &[T])>', '拆分首元素与剩余。'),
  vm('split_last', [], 'Option<(&T, &[T])>', '拆分尾元素与剩余。'),
  vm('split', ['predicate: impl FnMut(&T) -> bool'], 'Split<T>', '按谓词分割。'),
  vm('split_inclusive', ['predicate: impl FnMut(&T) -> bool'], 'SplitInclusive<T>', '分割并保留分隔元素。'),
  vm('rsplit', ['predicate: impl FnMut(&T) -> bool'], 'RSplit<T>', '从右分割。'),
  vm('chunks', ['chunk_size: usize'], 'Chunks<T>', '分块。'),
  vm('chunks_mut', ['chunk_size: usize'], 'ChunksMut<T>', '可变分块。'),
  vm('chunks_exact', ['chunk_size: usize'], 'ChunksExact<T>', '精确分块。'),
  vm('rchunks', ['chunk_size: usize'], 'RChunks<T>', '从右分块。'),
  vm('windows', ['size: usize'], 'Windows<T>', '滑动窗口。'),
  vm('iter', [], 'Iterator<Item = &T>', '不可变迭代器。'),
  vm('iter_mut', [], 'Iterator<Item = &mut T>', '可变迭代器。'),
  vm('to_vec', [], 'Vec<T>', '复制为 Vec（`T: Clone`）。'),
  vm('concat', [], 'Vec<T>', '拼接（元素为切片）。'),
  vm('join', ['sep: &T'], 'Vec<T>', '连接（元素为切片）。'),
  vm('contains', ['x: &T'], 'bool', '是否包含。'),
  vm('starts_with', ['needle: &[T]'], 'bool', '前缀判断。'),
  vm('ends_with', ['needle: &[T]'], 'bool', '后缀判断。'),
  vm('binary_search', ['x: &T'], 'Result<usize, usize>', '二分查找。'),
  vm('binary_search_by', ['f: impl FnMut(&T) -> Ordering'], 'Result<usize, usize>', '自定义二分。'),
  vm('partition_point', ['pred: impl FnMut(&T) -> bool'], 'usize', '划分点。'),
  vmm('sort', [], '()', '稳定排序。'),
  vmm('sort_by', ['compare: impl FnMut(&T, &T) -> Ordering'], '()', '自定义排序。'),
  vmm('sort_unstable', [], '()', '不稳定排序。'),
  vmm('reverse', [], '()', '反转。'),
  vmm('rotate_left', ['mid: usize'], '()', '左旋。'),
  vmm('rotate_right', ['mid: usize'], '()', '右旋。'),
  vmm('swap', ['a: usize', 'b: usize'], '()', '交换。'),
  vmm('fill', ['value: T'], '()', '填充。'),
  vmm('copy_from_slice', ['src: &[T]'], '()', '复制（长度必须一致）。'),
  vmm('clone_from_slice', ['src: &[T]'], '()', '克隆复制。'),
  vm('as_ptr', [], '*const T', '裸指针。'),
  vm('as_mut_ptr', [], '*mut T', '可变裸指针。'),
  vm('is_sorted', [], 'bool', '是否已排序。'),
  vm('is_sorted_by', ['compare: impl FnMut(&T, &T) -> bool'], 'bool', '按自定义比较判断有序。'),
  vm('align_to', [], '(&[A], &[T], &[B])', '按对齐拆分（unsafe）。')
];

const CHAR_METHODS = [
  vm('is_alphabetic', [], 'bool', '是否为字母。'),
  vm('is_numeric', [], 'bool', '是否为数字（含非 ASCII）。'),
  vm('is_alphanumeric', [], 'bool', '是否为字母或数字。'),
  vm('is_ascii', [], 'bool', '是否为 ASCII。'),
  vm('is_ascii_alphabetic', [], 'bool', '是否为 ASCII 字母。'),
  vm('is_ascii_digit', [], 'bool', '是否为 ASCII 数字。'),
  vm('is_ascii_hexdigit', [], 'bool', '是否为 ASCII 十六进制数字。'),
  vm('is_ascii_punctuation', [], 'bool', '是否为 ASCII 标点。'),
  vm('is_ascii_graphic', [], 'bool', '是否为 ASCII 可见字符。'),
  vm('is_ascii_whitespace', [], 'bool', '是否为 ASCII 空白。'),
  vm('is_ascii_uppercase', [], 'bool', '是否为 ASCII 大写。'),
  vm('is_ascii_lowercase', [], 'bool', '是否为 ASCII 小写。'),
  vm('is_control', [], 'bool', '是否为控制字符。'),
  vm('is_whitespace', [], 'bool', '是否为 Unicode 空白。'),
  vm('is_uppercase', [], 'bool', '是否为大写字母。'),
  vm('is_lowercase', [], 'bool', '是否为小写字母。'),
  vm('to_ascii_uppercase', [], 'char', 'ASCII 大写。'),
  vm('to_ascii_lowercase', [], 'char', 'ASCII 小写。'),
  vm('to_uppercase', [], 'ToUppercase', 'Unicode 大写映射迭代器。'),
  vm('to_lowercase', [], 'ToLowercase', 'Unicode 小写映射迭代器。'),
  vm('to_digit', ['radix: u32'], 'Option<u32>', '按给定进制解析为数字。'),
  m('from_digit', ['num: u32', 'radix: u32'], 'Option<char>', '从数字构造字符。'),
  vm('len_utf8', [], 'usize', 'UTF-8 编码字节数。'),
  vm('len_utf16', [], 'usize', 'UTF-16 码元数。'),
  vm('encode_utf8', ['dst: &mut str'], '&mut str', '写入 UTF-8 编码。'),
  vm('encode_utf16', ['dst: &mut [u16]'], '&mut [u16]', '写入 UTF-16 编码。'),
  vm('is_digit', ['radix: u32'], 'bool', '是否为指定进制的数字。'),
  vm('is_hex_digit', [], 'bool', '是否为十六进制数字。'),
  vm('escape_unicode', [], 'EscapeUnicode', '转义为 `\\u{...}`。'),
  vm('escape_default', [], 'EscapeDefault', '按 Rust 字面量规则转义。'),
  vm('eq_ignore_ascii_case', ['other: &char'], 'bool', '忽略 ASCII 大小写比较。'),
  m('from_u32', ['i: u32'], 'Option<char>', '从 Unicode 标量值构造。'),
  m('from_u32_unchecked', ['i: u32'], 'char', '不校验构造（unsafe）。')
];

const BOOL_METHODS = [
  cm('then', ['f: impl FnOnce() -> T'], 'Option<T>', '为 true 时调用 f 并返回 `Some`。'),
  cm('then_some', ['t: T'], 'Option<T>', '为 true 时返回 `Some(t)`。'),
  cm('then_some_else', ['f: impl FnOnce() -> T'], 'Option<T>', '为 true 时返回 Some，否则 None（nightly）。')
];

const DURATION_METHODS = [
  m('new', ['secs: u64', 'nanos: u32'], 'Duration', '构造 Duration。'),
  m('from_secs', ['secs: u64'], 'Duration', '从秒构造。'),
  m('from_millis', ['millis: u64'], 'Duration', '从毫秒构造。'),
  m('from_micros', ['micros: u64'], 'Duration', '从微秒构造。'),
  m('from_nanos', ['nanos: u64'], 'Duration', '从纳秒构造。'),
  m('from_secs_f64', ['secs: f64'], 'Duration', '从浮点秒构造。'),
  m('from_secs_f32', ['secs: f32'], 'Duration', '从 f32 秒构造。'),
  vm('as_secs', [], 'u64', '总秒数。'),
  vm('as_millis', [], 'u128', '总毫秒数。'),
  vm('as_micros', [], 'u128', '总微秒数。'),
  vm('as_nanos', [], 'u128', '总纳秒数。'),
  vm('as_secs_f64', [], 'f64', '浮点秒。'),
  vm('as_secs_f32', [], 'f32', 'f32 秒。'),
  vm('subsec_millis', [], 'u32', '不足一秒的毫秒部分。'),
  vm('subsec_micros', [], 'u32', '不足一秒的微秒部分。'),
  vm('subsec_nanos', [], 'u32', '不足一秒的纳秒部分。'),
  vm('is_zero', [], 'bool', '是否为零。'),
  vm('checked_add', ['rhs: Duration'], 'Option<Duration>', '溢出返回 None。'),
  vm('checked_sub', ['rhs: Duration'], 'Option<Duration>', '下溢返回 None。'),
  vm('checked_mul', ['rhs: u32'], 'Option<Duration>', '溢出返回 None。'),
  vm('checked_div', ['rhs: u32'], 'Option<Duration>', '除零返回 None。'),
  vm('saturating_add', ['rhs: Duration'], 'Duration', '饱和加。'),
  vm('saturating_sub', ['rhs: Duration'], 'Duration', '饱和减。'),
  vm('saturating_mul', ['rhs: u32'], 'Duration', '饱和乘。'),
  vm('mul_f64', ['rhs: f64'], 'Duration', '乘以浮点数。'),
  vm('div_f64', ['rhs: f64'], 'Duration', '除以浮点数。')
];

const PATH_METHODS = [
  m('new', ['s: impl AsRef<OsStr>'], '&Path', '从 OsStr 构造路径引用。'),
  vm('exists', [], 'bool', '路径是否存在。'),
  vm('try_exists', [], 'io::Result<bool>', '检查存在性并返回 IO 错误。'),
  vm('is_file', [], 'bool', '是否为普通文件。'),
  vm('is_dir', [], 'bool', '是否为目录。'),
  vm('is_symlink', [], 'bool', '是否为符号链接。'),
  vm('is_absolute', [], 'bool', '是否绝对路径。'),
  vm('is_relative', [], 'bool', '是否相对路径。'),
  vm('file_name', [], 'Option<&OsStr>', '文件名。'),
  vm('file_stem', [], 'Option<&OsStr>', '不含扩展名的文件名。'),
  vm('extension', [], 'Option<&OsStr>', '扩展名。'),
  vm('parent', [], 'Option<&Path>', '父目录。'),
  vm('ancestors', [], 'Ancestors', '祖先路径迭代器。'),
  vm('components', [], 'Components', '路径组件迭代器。'),
  vm('join', ['path: impl AsRef<Path>'], 'PathBuf', '拼接路径。'),
  vm('with_extension', ['ext: impl AsRef<OsStr>'], 'PathBuf', '替换扩展名。'),
  vm('with_file_name', ['file_name: impl AsRef<OsStr>'], 'PathBuf', '替换文件名。'),
  vm('as_os_str', [], '&OsStr', '借用为 OsStr。'),
  vm('to_str', [], 'Option<&str>', 'UTF-8 视图。'),
  vm('to_string_lossy', [], 'Cow<str>', '有损 UTF-8 字符串。'),
  vm('display', [], 'Display', '用于格式化的 Display 适配器。'),
  vm('metadata', [], 'io::Result<Metadata>', '读取元数据（跟随符号链接）。'),
  vm('symlink_metadata', [], 'io::Result<Metadata>', '读取元数据（不跟随符号链接）。'),
  vm('canonicalize', [], 'io::Result<PathBuf>', '规范化绝对路径。'),
  vm('read_dir', [], 'io::Result<ReadDir>', '读取目录项。'),
  vm('starts_with', ['base: impl AsRef<Path>'], 'bool', '是否以指定路径开头。'),
  vm('ends_with', ['child: impl AsRef<Path>'], 'bool', '是否以指定路径结尾。'),
  vm('strip_prefix', ['base: impl AsRef<Path>'], 'Result<&Path, StripPrefixError>', '去除前缀。'),
  vm('file_prefix', [], 'Option<&OsStr>', '第一个 `.` 前的部分。')
];

const PATHBUF_METHODS = [
  m('new', [], 'PathBuf', '创建空路径。'),
  m('with_capacity', ['capacity: usize'], 'PathBuf', '预分配容量。'),
  m('from', ['path: impl AsRef<Path>'], 'PathBuf', '从路径构造。'),
  vmm('push', ['path: impl AsRef<Path>'], '()', '追加路径组件。'),
  vmm('pop', [], 'bool', '移除最后一个组件。'),
  vmm('set_file_name', ['file_name: impl AsRef<OsStr>'], '()', '设置文件名。'),
  vmm('set_extension', ['extension: impl AsRef<OsStr>'], 'bool', '设置扩展名。'),
  vm('as_path', [], '&Path', '借用为 Path。'),
  vm('into_os_string', [], 'OsString', '转换为 OsString。'),
  vm('capacity', [], 'usize', '容量。'),
  vmm('reserve', ['additional: usize'], '()', '预留容量。'),
  vmm('clear', [], '()', '清空。'),
  vmm('shrink_to_fit', [], '()', '收缩容量。'),
  vm('clone', [], 'PathBuf', '克隆。')
];

const FILE_METHODS = [
  m('create', ['path: impl AsRef<Path>'], 'io::Result<File>', '创建（截断）文件用于写入。'),
  m('open', ['path: impl AsRef<Path>'], 'io::Result<File>', '以只读方式打开。'),
  m('create_new', ['path: impl AsRef<Path>'], 'io::Result<File>', '创建新文件，已存在则失败。'),
  m('options', [], 'OpenOptions', '获取 OpenOptions 构造器。'),
  vm('sync_all', [], 'io::Result<()>', '刷新所有数据与元数据到磁盘。'),
  vm('sync_data', [], 'io::Result<()>', '刷新数据到磁盘。'),
  vm('set_len', ['size: u64'], 'io::Result<()>', '截断/扩展文件长度。'),
  vm('metadata', [], 'io::Result<Metadata>', '文件元数据。'),
  vm('try_clone', [], 'io::Result<File>', '复制文件句柄。'),
  vm('set_permissions', ['perm: Permissions'], 'io::Result<()>', '设置权限。'),
  vm('read_to_string', ['buf: &mut String'], 'io::Result<usize>', '读取到字符串（`io::Read`）。'),
  vm('read_to_end', ['buf: &mut Vec<u8>'], 'io::Result<usize>', '读取到字节向量（`io::Read`）。'),
  vm('read_exact', ['buf: &mut [u8]'], 'io::Result<()>', '精确读满缓冲区（`io::Read`）。'),
  vm('write_all', ['buf: &[u8]'], 'io::Result<()>', '写入全部字节（`io::Write`）。'),
  vm('write', ['buf: &[u8]'], 'io::Result<usize>', '写入部分字节（`io::Write`）。'),
  vm('flush', [], 'io::Result<()>', '刷新缓冲（`io::Write`）。'),
  vm('seek', ['pos: SeekFrom'], 'io::Result<u64>', '移动读写位置（`io::Seek`）。'),
  vm('rewind', [], 'io::Result<()>', '回到开头（`io::Seek`）。'),
  vm('stream_position', [], 'io::Result<u64>', '当前位置（`io::Seek`）。')
];

const ITERATOR_METHODS = [
  vmm('next', [], 'Option<Item>', '获取下一个元素。'),
  vm('size_hint', [], '(usize, Option<usize>)', '剩余长度估计。'),
  cm('count', [], 'usize', '消耗迭代器并计数。'),
  cm('last', [], 'Option<Item>', '消耗并返回最后一个元素。'),
  cm('nth', ['n: usize'], 'Option<Item>', '返回第 n 个元素。'),
  cm('step_by', ['step: usize'], 'Iterator', '按步长迭代。'),
  cm('chain', ['other: impl IntoIterator<Item = Item>'], 'Iterator', '连接两个迭代器。'),
  cm('zip', ['other: impl IntoIterator'], 'Iterator<Item = (Item, OtherItem)>', '逐元素配对。'),
  cm('map', ['f: impl FnMut(Item) -> B'], 'Iterator<Item = B>', '映射每个元素。'),
  cm('for_each', ['f: impl FnMut(Item)'], '()', '对每个元素执行副作用。'),
  cm('filter', ['predicate: impl FnMut(&Item) -> bool'], 'Iterator<Item = Item>', '保留满足条件的元素。'),
  cm('filter_map', ['f: impl FnMut(Item) -> Option<B>'], 'Iterator<Item = B>', '映射并过滤。'),
  cm('flatten', [], 'Iterator<Item = Item::Item>', '展平嵌套迭代器。'),
  cm('flat_map', ['f: impl FnMut(Item) -> U'], 'Iterator<Item = U::Item>', '映射并展平。'),
  cm('peekable', [], 'Peekable<Item>', '包装为可窥视迭代器。'),
  cm('skip_while', ['predicate: impl FnMut(&Item) -> bool'], 'Iterator', '跳过开头满足条件的元素。'),
  cm('take_while', ['predicate: impl FnMut(&Item) -> bool'], 'Iterator', '取开头满足条件的元素。'),
  cm('map_while', ['f: impl FnMut(Item) -> Option<B>'], 'Iterator<Item = B>', '映射直到 None。'),
  cm('skip', ['n: usize'], 'Iterator', '跳过前 n 个。'),
  cm('take', ['n: usize'], 'Iterator', '只取前 n 个。'),
  cm('scan', ['initial_state: St', 'f: impl FnMut(&mut St, Item) -> Option<B>'], 'Iterator<Item = B>', '带状态扫描。'),
  cm('fuse', [], 'FusedIterator', '遇到 None 后永远返回 None。'),
  cm('inspect', ['f: impl FnMut(&Item)'], 'Iterator', '观察每个元素。'),
  vmm('by_ref', [], '&mut Self', '借用迭代器，便于部分消费。'),
  cm('collect', ['type: B'], 'B', '收集为集合；常配 `collect::<Vec<_>>()`。'),
  cm('partition', ['f: impl FnMut(Item) -> bool'], '(B, B)', '按谓词分成两个集合。'),
  cm('fold', ['init: B', 'f: impl FnMut(B, Item) -> B'], 'B', '折叠。'),
  cm('reduce', ['f: impl FnMut(Item, Item) -> Item'], 'Option<Item>', '用首个元素折叠。'),
  cm('all', ['f: impl FnMut(Item) -> bool'], 'bool', '是否全部满足。'),
  cm('any', ['f: impl FnMut(Item) -> bool'], 'bool', '是否存在满足的元素。'),
  cm('find', ['predicate: impl FnMut(&Item) -> bool'], 'Option<Item>', '查找首个满足的元素。'),
  cm('find_map', ['f: impl FnMut(Item) -> Option<B>'], 'Option<B>', '查找并映射。'),
  cm('position', ['predicate: impl FnMut(Item) -> bool'], 'Option<usize>', '满足条件的索引。'),
  cm('rposition', ['predicate: impl FnMut(Item) -> bool'], 'Option<usize>', '从右查找索引。'),
  cm('max', [], 'Option<Item>', '最大元素。'),
  cm('min', [], 'Option<Item>', '最小元素。'),
  cm('max_by', ['compare: impl FnMut(&Item, &Item) -> Ordering'], 'Option<Item>', '自定义最大。'),
  cm('min_by', ['compare: impl FnMut(&Item, &Item) -> Ordering'], 'Option<Item>', '自定义最小。'),
  cm('max_by_key', ['f: impl FnMut(&Item) -> B'], 'Option<Item>', '按 key 最大。'),
  cm('min_by_key', ['f: impl FnMut(&Item) -> B'], 'Option<Item>', '按 key 最小。'),
  cm('rev', [], 'Iterator', '反向迭代（需 DoubleEndedIterator）。'),
  cm('unzip', [], '(B, C)', '拆成两个集合。'),
  cm('copied', [], 'Iterator<Item = T>', '复制元素（`Item = &T`）。'),
  cm('cloned', [], 'Iterator<Item = T>', '克隆元素（`Item = &T`）。'),
  cm('cycle', [], 'Iterator', '无限循环迭代。'),
  cm('enumerate', [], 'Iterator<Item = (usize, Item)>', '带索引迭代。'),
  cm('sum', ['type: S'], 'S', '求和；常写作 `.sum::<i32>()`。'),
  cm('product', ['type: P'], 'P', '求积。'),
  cm('cmp', ['other: impl IntoIterator<Item = Item>'], 'Ordering', '字典序比较。'),
  cm('eq', ['other: impl IntoIterator<Item = Item>'], 'bool', '元素逐一相等。'),
  cm('ne', ['other: impl IntoIterator<Item = Item>'], 'bool', '存在不相等。'),
  cm('lt', ['other: impl IntoIterator<Item = Item>'], 'bool', '字典序小于。'),
  cm('le', ['other: impl IntoIterator<Item = Item>'], 'bool', '字典序小于等于。'),
  cm('gt', ['other: impl IntoIterator<Item = Item>'], 'bool', '字典序大于。'),
  cm('ge', ['other: impl IntoIterator<Item = Item>'], 'bool', '字典序大于等于。'),
  cm('is_sorted', [], 'bool', '是否已排序。'),
  cm('is_sorted_by', ['compare: impl FnMut(&Item, &Item) -> bool'], 'bool', '自定义有序判断。'),
  cm('is_sorted_by_key', ['f: impl FnMut(&Item) -> K'], 'bool', '按 key 有序判断。')
];

const PEEKABLE_METHODS = [
  vmm('peek', [], 'Option<&Item>', '查看下一个元素但不消费。'),
  vmm('next_if', ['predicate: impl FnOnce(&Item) -> bool'], 'Option<Item>', '满足条件才消费。'),
  vmm('next_if_eq', ['expected: &Item'], 'Option<Item>', '等于期望值才消费。')
];

const READER_METHODS = [
  vmm('read', ['buf: &mut [u8]'], 'io::Result<usize>', '读取部分字节。'),
  vmm('read_to_end', ['buf: &mut Vec<u8>'], 'io::Result<usize>', '读到 EOF。'),
  vmm('read_to_string', ['buf: &mut String'], 'io::Result<usize>', '读到 EOF 并校验 UTF-8。'),
  vmm('read_exact', ['buf: &mut [u8]'], 'io::Result<()>', '精确读满。'),
  vmm('read_vectored', ['bufs: &mut [IoSliceMut]'], 'io::Result<usize>', '分散读取。'),
  vm('bytes', [], 'Bytes<Self>', '按字节迭代（`BufRead`）。'),
  vm('chain', ['next: R'], 'Chain<Self, R>', '连接另一个 reader。'),
  vm('take', ['limit: u64'], 'Take<Self>', '最多读取 limit 字节。'),
  vm('by_ref', [], '&mut Self', '借用 reader。')
];

const WRITER_METHODS = [
  vmm('write', ['buf: &[u8]'], 'io::Result<usize>', '写入部分字节。'),
  vmm('write_all', ['buf: &[u8]'], 'io::Result<()>', '写入全部字节。'),
  vmm('write_vectored', ['bufs: &[IoSlice]'], 'io::Result<usize>', '分散写入。'),
  vmm('flush', [], 'io::Result<()>', '刷新缓冲。'),
  vmm('write_fmt', ['args: Arguments'], 'io::Result<()>', '格式化写入。'),
  vm('by_ref', [], '&mut Self', '借用 writer。')
];

const BUFREAD_METHODS = [
  vmm('fill_buf', [], 'io::Result<&[u8]>', '填充并返回内部缓冲。'),
  vmm('consume', ['amt: usize'], '()', '消费缓冲区中的 amt 字节。'),
  vmm('read_until', ['byte: u8', 'buf: &mut Vec<u8>'], 'io::Result<usize>', '读到分隔字节。'),
  vmm('read_line', ['buf: &mut String'], 'io::Result<usize>', '读一行（含换行）。'),
  vm('split', ['byte: u8'], 'Split<Self>', '按字节分割。'),
  vm('lines', [], 'Lines<Self>', '按行迭代。')
];

const SEEK_METHODS = [
  vmm('seek', ['pos: SeekFrom'], 'io::Result<u64>', '移动读写位置。'),
  vmm('rewind', [], 'io::Result<()>', '回到开头。'),
  vm('stream_position', [], 'io::Result<u64>', '当前读写位置。'),
  vmm('seek_relative', ['offset: i64'], 'io::Result<()>', '相对当前位置移动（BufReader）。')
];

const FUTURE_METHODS = [
  vmm('poll', ["cx: &mut Context<'_>"], 'Poll<Self::Output>', '轮询 Future 状态。'),
  cm('wait', [], 'Self::Output', '阻塞等待（nightly）。')
];

const JOINHANDLE_METHODS = [
  vm('join', [], 'thread::Result<T>', '等待线程结束并获取返回值。'),
  vm('is_finished', [], 'bool', '线程是否已结束。'),
  vm('thread', [], '&Thread', '获取线程句柄。')
];

const SENDER_METHODS = [
  vm('send', ['t: T'], 'Result<(), SendError<T>>', '发送消息；接收端关闭则失败。'),
  vm('clone', [], 'Sender<T>', '克隆发送端。')
];

const RECEIVER_METHODS = [
  vm('recv', [], 'Result<T, RecvError>', '阻塞接收。'),
  vm('try_recv', [], 'Result<T, TryRecvError>', '非阻塞接收。'),
  vm('recv_timeout', ['timeout: Duration'], 'Result<T, RecvTimeoutError>', '带超时接收。'),
  vm('iter', [], 'Iter<T>', '阻塞迭代直到发送端关闭。'),
  vm('try_iter', [], 'TryIter<T>', '非阻塞迭代。')
];

const GUARD_METHODS = [
  vm('lock', [], 'LockResult<MutexGuard<T>>', '获取互斥锁。'),
  vm('try_lock', [], 'TryLockResult<MutexGuard<T>>', '尝试获取锁。'),
  vm('get_mut', [], '&mut T', '不需要加锁地获取内部值（需 &mut 锁）。'),
  cm('into_inner', [], 'T', '取出内部值。')
];

const RWGUARD_METHODS = [
  vm('read', [], 'LockResult<RwLockReadGuard<T>>', '获取读锁。'),
  vm('write', [], 'LockResult<RwLockWriteGuard<T>>', '获取写锁。'),
  vm('try_read', [], 'TryLockResult<RwLockReadGuard<T>>', '尝试读锁。'),
  vm('try_write', [], 'TryLockResult<RwLockWriteGuard<T>>', '尝试写锁。'),
  vm('get_mut', [], '&mut T', '获取内部可变引用。'),
  cm('into_inner', [], 'T', '取出内部值。')
];

const TYPE = (name, opts) => ({
  name,
  kind: 'struct',
  generics: [],
  doc: '',
  assoc: [],
  methods: [],
  derefTo: null,
  traits: [],
  ...opts
});

const TYPES = {
  Vec: TYPE('Vec', {
    generics: ['T'],
    doc: '可增长的连续数组。`Vec<T>` 拥有元素，索引访问为 O(1)，尾部 push/pop 均摊 O(1)。',
    assoc: VEC_METHODS.filter((x) => x.params.every((p) => !p.includes('self'))),
    methods: VEC_METHODS.filter((x) => x.params.some((p) => p.includes('self'))),
    derefTo: 'slice'
  }),
  String: TYPE('String', {
    doc: '可增长的 UTF-8 字符串。`String` 拥有数据，`&str` 是借用视图。',
    assoc: STRING_METHODS.filter((x) => x.params.every((p) => !p.includes('self'))),
    methods: STRING_METHODS.filter((x) => x.params.some((p) => p.includes('self'))),
    derefTo: 'str'
  }),
  str: TYPE('str', {
    kind: 'primitive',
    doc: 'UTF-8 字符串切片（通常写作 `&str`）。不可增长，但拥有完整字符串查询/切片 API。',
    assoc: STR_METHODS.filter((x) => x.params.every((p) => !p.includes('self'))),
    methods: STR_METHODS.filter((x) => x.params.some((p) => p.includes('self')))
  }),
  Option: TYPE('Option', {
    kind: 'enum',
    generics: ['T'],
    doc: '可选值：`Some(T)` 或 `None`。标准库用 Option 代替空指针。',
    assoc: OPTION_METHODS.filter((x) => x.params.every((p) => !p.includes('self'))),
    methods: OPTION_METHODS.filter((x) => x.params.some((p) => p.includes('self'))),
    variants: ['Some', 'None']
  }),
  Result: TYPE('Result', {
    kind: 'enum',
    generics: ['T', 'E'],
    doc: '可恢复错误：`Ok(T)` 或 `Err(E)`。`?` 运算符会提前返回错误。',
    assoc: RESULT_METHODS.filter((x) => x.params.every((p) => !p.includes('self'))),
    methods: RESULT_METHODS.filter((x) => x.params.some((p) => p.includes('self'))),
    variants: ['Ok', 'Err']
  }),
  HashMap: TYPE('HashMap', {
    generics: ['K', 'V'],
    doc: '基于哈希表的键值映射。键需实现 `Eq + Hash`；迭代顺序不固定。',
    assoc: HASHMAP_METHODS.filter((x) => x.params.every((p) => !p.includes('self'))),
    methods: HASHMAP_METHODS.filter((x) => x.params.some((p) => p.includes('self')))
  }),
  Entry: TYPE('Entry', {
    kind: 'enum',
    generics: ['K', 'V'],
    doc: 'HashMap/BTreeMap 的 Entry API，用于原子地“存在则改、不存在则插”。',
    methods: ENTRY_METHODS
  }),
  HashSet: TYPE('HashSet', {
    generics: ['T'],
    doc: '基于哈希表的集合。元素需实现 `Eq + Hash`。',
    assoc: HASHSET_METHODS.filter((x) => x.params.every((p) => !p.includes('self'))),
    methods: HASHSET_METHODS.filter((x) => x.params.some((p) => p.includes('self')))
  }),
  BTreeMap: TYPE('BTreeMap', {
    generics: ['K', 'V'],
    doc: '基于 B 树的有序键值映射。键需实现 `Ord`；可按范围迭代。',
    assoc: BTREEMAP_METHODS.filter((x) => x.params.every((p) => !p.includes('self'))),
    methods: BTREEMAP_METHODS.filter((x) => x.params.some((p) => p.includes('self')))
  }),
  BTreeSet: TYPE('BTreeSet', {
    generics: ['T'],
    doc: '基于 B 树的有序集合。元素需实现 `Ord`。',
    assoc: BTREESET_METHODS.filter((x) => x.params.every((p) => !p.includes('self'))),
    methods: BTREESET_METHODS.filter((x) => x.params.some((p) => p.includes('self')))
  }),
  VecDeque: TYPE('VecDeque', {
    generics: ['T'],
    doc: '双端队列。两端 push/pop 均摊 O(1)，也支持按索引访问。',
    assoc: VECDEQUE_METHODS.filter((x) => x.params.every((p) => !p.includes('self'))),
    methods: VECDEQUE_METHODS.filter((x) => x.params.some((p) => p.includes('self')))
  }),
  BinaryHeap: TYPE('BinaryHeap', {
    generics: ['T'],
    doc: '二叉最大堆。`push`/`pop` 为 O(log n)，`peek` 为 O(1)。',
    assoc: BINARYHEAP_METHODS.filter((x) => x.params.every((p) => !p.includes('self'))),
    methods: BINARYHEAP_METHODS.filter((x) => x.params.some((p) => p.includes('self')))
  }),
  LinkedList: TYPE('LinkedList', {
    generics: ['T'],
    doc: '双向链表。日常优先使用 Vec/VecDeque；链表在任意位置拼接时才有优势。',
    assoc: [
      m('new', [], 'LinkedList<T>', '创建空链表。'),
      m('from', ['iter: impl IntoIterator<Item = T>'], 'LinkedList<T>', '从迭代器构造。')
    ],
    methods: [
      vmm('push_front', ['value: T'], '()', '头插。'),
      vmm('push_back', ['value: T'], '()', '尾插。'),
      vm('pop_front', [], 'Option<T>', '头删。'),
      vm('pop_back', [], 'Option<T>', '尾删。'),
      vm('front', [], 'Option<&T>', '头元素。'),
      vm('back', [], 'Option<&T>', '尾元素。'),
      vm('iter', [], 'Iter<T>', '迭代器。'),
      vm('len', [], 'usize', '长度。'),
      vm('is_empty', [], 'bool', '是否为空。'),
      vmm('clear', [], '()', '清空。')
    ]
  }),
  slice: TYPE('slice', {
    doc: '切片 `[T]`（通常以 `&[T]` / `&mut [T]` 使用），是连续元素视图。',
    generics: ['T'],
    methods: SLICE_METHODS
  }),
  array: TYPE('array', {
    doc: '固定长度数组 `[T; N]`，实现 `IntoIterator`，可自动借用为切片。',
    generics: ['T'],
    derefTo: 'slice',
    methods: [
      vm('len', [], 'usize', '元素个数（固定）。')
    ]
  }),
  tuple: TYPE('tuple', {
    doc: '元组；字段用 `.0`、`.1` 访问。',
    methods: []
  }),
  Box: TYPE('Box', {
    generics: ['T'],
    doc: '拥有堆分配的指针。`Box<T>` 可用于递归类型和 Trait 对象。',
    assoc: [
      m('new', ['value: T'], 'Box<T>', '把值放到堆上。'),
      m('pin', ['value: T'], 'Pin<Box<T>>', '把值固定在堆上。'),
      m('leak', ['value: T'], '&mut T', '泄漏为 `\'static` 引用。'),
      m('into_raw', ['b: Box<T>'], '*mut T', '转换为裸指针（unsafe）。'),
      m('from_raw', ['raw: *mut T'], 'Box<T>', '从裸指针恢复（unsafe）。')
    ],
    derefTo: '$0'
  }),
  Rc: TYPE('Rc', {
    generics: ['T'],
    doc: '单线程引用计数指针。`Rc::clone` 只增加计数；内部值默认不可变。',
    assoc: [
      m('new', ['value: T'], 'Rc<T>', '创建 Rc。'),
      m('pin', ['value: T'], 'Pin<Rc<T>>', '创建固定的 Rc。'),
      m('try_unwrap', ['this: Rc<T>'], 'Result<T, Rc<T>>', '计数为 1 时取出内部值。'),
      m('get_mut', ['this: &mut Rc<T>'], 'Option<&mut T>', '计数为 1 时获取可变引用。'),
      m('strong_count', ['this: &Rc<T>'], 'usize', '强引用计数。'),
      m('weak_count', ['this: &Rc<T>'], 'usize', '弱引用计数。'),
      m('downgrade', ['this: &Rc<T>'], 'Weak<T>', '创建弱引用。'),
      m('ptr_eq', ['this: &Rc<T>', 'other: &Rc<T>'], 'bool', '指针是否相同。'),
      m('into_raw', ['this: Rc<T>'], '*const T', '转换为裸指针。'),
      m('from_raw', ['ptr: *const T'], 'Rc<T>', '从裸指针恢复（unsafe）。')
    ],
    derefTo: '$0'
  }),
  Arc: TYPE('Arc', {
    generics: ['T'],
    doc: '线程安全引用计数指针。克隆开销小，适合跨线程共享只读数据。',
    assoc: [
      m('new', ['value: T'], 'Arc<T>', '创建 Arc。'),
      m('pin', ['value: T'], 'Pin<Arc<T>>', '创建固定的 Arc。'),
      m('try_unwrap', ['this: Arc<T>'], 'Result<T, Arc<T>>', '计数为 1 时取出内部值。'),
      m('get_mut', ['this: &mut Arc<T>'], 'Option<&mut T>', '计数为 1 时获取可变引用。'),
      m('strong_count', ['this: &Arc<T>'], 'usize', '强引用计数。'),
      m('weak_count', ['this: &Arc<T>'], 'usize', '弱引用计数。'),
      m('downgrade', ['this: &Arc<T>'], 'Weak<T>', '创建弱引用。'),
      m('ptr_eq', ['this: &Arc<T>', 'other: &Arc<T>'], 'bool', '指针是否相同。'),
      m('into_raw', ['this: Arc<T>'], '*const T', '转换为裸指针。'),
      m('from_raw', ['ptr: *const T'], 'Arc<T>', '从裸指针恢复（unsafe）。')
    ],
    derefTo: '$0'
  }),
  Weak: TYPE('Weak', {
    generics: ['T'],
    doc: '弱引用，不会阻止值被释放。用 `upgrade` 获取 `Option<Rc<T>>`。',
    assoc: [m('new', [], 'Weak<T>', '创建空弱引用。')],
    methods: [
      vm('upgrade', [], 'Option<Rc<T>>', '升级为强引用。'),
      vm('strong_count', [], 'usize', '强引用计数。'),
      vm('weak_count', [], 'usize', '弱引用计数。'),
      vm('ptr_eq', ['other: &Weak<T>'], 'bool', '指针是否相同。')
    ]
  }),
  Cell: TYPE('Cell', {
    generics: ['T'],
    doc: '内部可变性（Copy 值）。`get`/`set` 不需要 `&mut self`。',
    assoc: [m('new', ['value: T'], 'Cell<T>', '创建 Cell。')],
    methods: [
      vm('get', [], 'T', '读取值（`T: Copy`）。'),
      vm('set', ['value: T'], '()', '写入值。'),
      cm('replace', ['value: T'], 'T', '替换并返回旧值。'),
      cm('take', [], 'T', '取出值，留下 `T::default()`。'),
      cm('swap', ['other: &Cell<T>'], '()', '交换两个 Cell 的值。'),
      vm('as_ptr', [], '*mut T', '裸指针。'),
      vm('get_mut', [], '&mut T', '获取内部可变引用。'),
      cm('into_inner', [], 'T', '取出内部值。')
    ]
  }),
  RefCell: TYPE('RefCell', {
    generics: ['T'],
    doc: '运行时借用检查的内部可变性。`borrow`/`borrow_mut` 在冲突时 panic，`try_borrow*` 返回 Result。',
    assoc: [m('new', ['value: T'], 'RefCell<T>', '创建 RefCell。')],
    methods: [
      vm('borrow', [], 'Ref<T>', '不可变借用。'),
      vm('borrow_mut', [], 'RefMut<T>', '可变借用。'),
      vm('try_borrow', [], 'Result<Ref<T>, BorrowError>', '尝试不可变借用。'),
      vm('try_borrow_mut', [], 'Result<RefMut<T>, BorrowMutError>', '尝试可变借用。'),
      cm('into_inner', [], 'T', '取出内部值。'),
      vm('get_mut', [], '&mut T', '获取内部可变引用。'),
      cm('replace', ['value: T'], 'T', '替换并返回旧值。'),
      cm('swap', ['other: &RefCell<T>'], '()', '交换内部值。'),
      cm('take', [], 'T', '取出值，留下默认值。'),
      vm('as_ptr', [], '*mut T', '裸指针。')
    ]
  }),
  Ref: TYPE('Ref', {
    generics: ['T'],
    doc: 'RefCell 的不可变借用守卫。',
    derefTo: '$0'
  }),
  RefMut: TYPE('RefMut', {
    generics: ['T'],
    doc: 'RefCell 的可变借用守卫。',
    derefTo: '$0'
  }),
  Mutex: TYPE('Mutex', {
    generics: ['T'],
    doc: '互斥锁。`lock()` 返回 `MutexGuard`，离开作用域自动解锁；锁中毒时返回 PoisonError。',
    assoc: [m('new', ['value: T'], 'Mutex<T>', '创建互斥锁。')],
    methods: GUARD_METHODS
  }),
  RwLock: TYPE('RwLock', {
    generics: ['T'],
    doc: '读写锁。允许多个读者或一个写者；写者优先。',
    assoc: [m('new', ['value: T'], 'RwLock<T>', '创建读写锁。')],
    methods: RWGUARD_METHODS
  }),
  MutexGuard: TYPE('MutexGuard', {
    generics: ['T'],
    doc: 'Mutex 的锁守卫；Deref/DerefMut 到 T，drop 时解锁。',
    derefTo: '$0'
  }),
  RwLockReadGuard: TYPE('RwLockReadGuard', {
    generics: ['T'],
    doc: 'RwLock 读守卫。',
    derefTo: '$0'
  }),
  RwLockWriteGuard: TYPE('RwLockWriteGuard', {
    generics: ['T'],
    doc: 'RwLock 写守卫。',
    derefTo: '$0'
  }),
  Path: TYPE('Path', {
    doc: '文件系统路径（通常借用形式 `&Path`）。平台原生 OsStr 表示，不保证 UTF-8。',
    assoc: [m('new', ['s: impl AsRef<OsStr>'], '&Path', '从 OsStr 构造路径引用。')],
    methods: PATH_METHODS.filter((x) => x.params.some((p) => p.includes('self')))
  }),
  PathBuf: TYPE('PathBuf', {
    doc: '拥有所有权的路径，可增长。Deref 到 `Path`。',
    assoc: PATHBUF_METHODS.filter((x) => x.params.every((p) => !p.includes('self'))),
    methods: PATHBUF_METHODS.filter((x) => x.params.some((p) => p.includes('self'))),
    derefTo: 'Path'
  }),
  File: TYPE('File', {
    doc: '打开的文件句柄。读写方法来自 `io::Read` / `io::Write` / `io::Seek` 等 Trait。',
    assoc: FILE_METHODS.filter((x) => x.params.every((p) => !p.includes('self'))),
    methods: FILE_METHODS.filter((x) => x.params.some((p) => p.includes('self'))),
    traits: ['Read', 'Write', 'Seek']
  }),
  BufReader: TYPE('BufReader', {
    generics: ['R'],
    doc: '带缓冲的读取器，减少系统调用。按行读取常用 `lines()` / `read_line()`。',
    assoc: [m('new', ['inner: R'], 'BufReader<R>', '包装读取器（默认 8 KiB 缓冲）。')],
    methods: [...BUFREAD_METHODS, ...READER_METHODS, ...SEEK_METHODS],
    derefTo: '$0'
  }),
  BufWriter: TYPE('BufWriter', {
    generics: ['W'],
    doc: '带缓冲的写入器。drop 时会尝试 flush，但错误会被忽略；重要数据请显式 `flush()`。',
    assoc: [m('new', ['inner: W'], 'BufWriter<W>', '包装写入器。')],
    methods: [...WRITER_METHODS],
    derefTo: '$0'
  }),
  Duration: TYPE('Duration', {
    doc: '时间跨度，纳秒精度，可表示正负之外的较长范围（仅非负）。',
    assoc: DURATION_METHODS.filter((x) => x.params.every((p) => !p.includes('self'))),
    methods: DURATION_METHODS.filter((x) => x.params.some((p) => p.includes('self')))
  }),
  Instant: TYPE('Instant', {
    doc: '单调时钟时间点，适合测量耗时。',
    assoc: [m('now', [], 'Instant', '当前时间点。')],
    methods: [
      vm('elapsed', [], 'Duration', '从该时间点到现在的耗时。'),
      vm('duration_since', ['earlier: Instant'], 'Duration', '与更早时间点的差。'),
      vm('checked_duration_since', ['earlier: Instant'], 'Option<Duration>', '差值，时钟异常返回 None。'),
      vm('saturating_duration_since', ['earlier: Instant'], 'Duration', '饱和差值。'),
      vm('checked_add', ['duration: Duration'], 'Option<Instant>', '加上时间跨度。'),
      vm('checked_sub', ['duration: Duration'], 'Option<Instant>', '减去时间跨度。')
    ]
  }),
  SystemTime: TYPE('SystemTime', {
    doc: '系统时钟时间点，可能与 UNIX_EPOCH 比较。',
    assoc: [
      m('now', [], 'SystemTime', '当前系统时间。'),
      m('UNIX_EPOCH', [], 'SystemTime', 'Unix 纪元关联常量。')
    ],
    methods: [
      vm('duration_since', ['earlier: SystemTime'], 'Result<Duration, SystemTimeError>', '与更早时间的差。'),
      vm('elapsed', [], 'Result<Duration, SystemTimeError>', '从该时间到现在的耗时。'),
      vm('checked_add', ['duration: Duration'], 'Option<SystemTime>', '加上时间跨度。'),
      vm('checked_sub', ['duration: Duration'], 'Option<SystemTime>', '减去时间跨度。')
    ]
  }),
  JoinHandle: TYPE('JoinHandle', {
    generics: ['T'],
    doc: '线程句柄；`join()` 阻塞等待并获取线程返回值。',
    methods: JOINHANDLE_METHODS
  }),
  Sender: TYPE('Sender', {
    generics: ['T'],
    doc: 'mpsc 发送端；可克隆给多个生产者。',
    methods: SENDER_METHODS
  }),
  Receiver: TYPE('Receiver', {
    generics: ['T'],
    doc: 'mpsc 接收端；`recv()` 阻塞，`try_recv()` 非阻塞。',
    methods: RECEIVER_METHODS
  }),
  Peekable: TYPE('Peekable', {
    generics: ['Item'],
    doc: '可窥视的迭代器包装。',
    methods: PEEKABLE_METHODS
  }),
  Cow: TYPE('Cow', {
    generics: ['B'],
    doc: '写时克隆：`Cow<\'a, B>` 可以是借用或拥有。',
    methods: [
      cm('into_owned', [], 'B::Owned', '确保拥有并返回。'),
      vmm('to_mut', [], '&mut B::Owned', '需要时克隆并返回可变引用。'),
      vm('borrowed', [], '&B', '获取借用视图。')
    ],
    derefTo: '$0'
  }),
  Ordering: TYPE('Ordering', {
    kind: 'enum',
    doc: '比较结果：`Less`、`Equal`、`Greater`。',
    assoc: [],
    methods: [
      vm('reverse', [], 'Ordering', '反转顺序。'),
      vm('then', ['other: Ordering'], 'Ordering', '自身相等时采用另一个比较结果。'),
      vm('then_with', ['f: impl FnOnce() -> Ordering'], 'Ordering', '惰性链式比较。'),
      vm('is_lt', [], 'bool', '是否 Less。'),
      vm('is_le', [], 'bool', '是否 Less 或 Equal。'),
      vm('is_gt', [], 'bool', '是否 Greater。'),
      vm('is_ge', [], 'bool', '是否 Greater 或 Equal。'),
      vm('is_eq', [], 'bool', '是否 Equal。')
    ],
    variants: ['Less', 'Equal', 'Greater']
  }),
  Utf8Error: TYPE('Utf8Error', {
    kind: 'struct',
    doc: 'UTF-8 校验错误。',
    methods: [
      vm('valid_up_to', [], 'usize', '最后一个合法字节之后的位置。'),
      vm('error_len', [], 'Option<u8>', '非法序列长度。')
    ]
  }),
  ParseIntError: TYPE('ParseIntError', {
    kind: 'struct',
    doc: '整数解析错误。',
    methods: []
  }),
  ParseFloatError: TYPE('ParseFloatError', {
    kind: 'struct',
    doc: '浮点数解析错误。',
    methods: []
  }),
  io_Result: TYPE('io::Result', {
    kind: 'type',
    generics: ['T'],
    doc: '`Result<T, std::io::Error>` 的别名。'
  })
};

// Primitive integer types.
for (const name of ['u8', 'u16', 'u32', 'u64', 'u128', 'usize', 'i8', 'i16', 'i32', 'i64', 'i128', 'isize']) {
  TYPES[name] = TYPE(name, {
    kind: 'primitive',
    doc: `${name}：${name.startsWith('u') ? '无符号' : '有符号'}整数。`,
    assoc: INT_ASSOC.slice(),
    methods: INT_METHODS.slice()
  });
}

for (const name of ['f32', 'f64']) {
  TYPES[name] = TYPE(name, {
    kind: 'primitive',
    doc: `${name}：IEEE-754 浮点数。`,
    assoc: FLOAT_ASSOC.slice(),
    methods: FLOAT_METHODS.slice()
  });
}

TYPES.bool = TYPE('bool', { kind: 'primitive', doc: '布尔值。', methods: BOOL_METHODS.slice() });
TYPES.char = TYPE('char', { kind: 'primitive', doc: 'Unicode 标量值。', assoc: CHAR_METHODS.filter((x) => x.params.every((p) => !p.includes('self'))), methods: CHAR_METHODS.filter((x) => x.params.some((p) => p.includes('self'))) });
TYPES.unit = TYPE('()', { kind: 'primitive', doc: '单元类型，表示无返回值。' });

// Additional std types that show up constantly in application code.
Object.assign(TYPES, {
  Metadata: TYPE('Metadata', {
    doc: '文件元数据（`std::fs::Metadata`）。',
    methods: [
      vm('is_file', [], 'bool', '是否为普通文件。'),
      vm('is_dir', [], 'bool', '是否为目录。'),
      vm('is_symlink', [], 'bool', '是否为符号链接。'),
      vm('len', [], 'u64', '文件字节数。'),
      vm('permissions', [], 'Permissions', '文件权限。'),
      vm('modified', [], 'io::Result<SystemTime>', '最后修改时间。'),
      vm('created', [], 'io::Result<SystemTime>', '创建时间。'),
      vm('accessed', [], 'io::Result<SystemTime>', '最后访问时间。'),
      vm('file_type', [], 'FileType', '文件类型。')
    ]
  }),
  FileType: TYPE('FileType', {
    doc: '文件类型（`std::fs::FileType`）。',
    methods: [
      vm('is_file', [], 'bool', '是否为普通文件。'),
      vm('is_dir', [], 'bool', '是否为目录。'),
      vm('is_symlink', [], 'bool', '是否为符号链接。')
    ]
  }),
  Permissions: TYPE('Permissions', {
    doc: '文件权限（`std::fs::Permissions`）。',
    methods: [vm('readonly', [], 'bool', '是否只读。')]
  }),
  OpenOptions: TYPE('OpenOptions', {
    doc: '文件打开选项构造器（`std::fs::OpenOptions`）。',
    assoc: [m('new', [], 'OpenOptions', '创建默认选项（只读）。')],
    methods: [
      vmm('read', ['read: bool'], '&mut OpenOptions', '设置是否可读。'),
      vmm('write', ['write: bool'], '&mut OpenOptions', '设置是否可写。'),
      vmm('append', ['append: bool'], '&mut OpenOptions', '设置追加模式。'),
      vmm('truncate', ['truncate: bool'], '&mut OpenOptions', '设置是否截断。'),
      vmm('create', ['create: bool'], '&mut OpenOptions', '不存在时创建。'),
      vmm('create_new', ['create_new: bool'], '&mut OpenOptions', '必须新建，已存在则失败。'),
      vm('open', ['path: impl AsRef<Path>'], 'io::Result<File>', '按选项打开文件。')
    ]
  }),
  DirEntry: TYPE('DirEntry', {
    doc: '目录项（`std::fs::DirEntry`）。',
    methods: [
      vm('path', [], 'PathBuf', '完整路径。'),
      vm('file_name', [], 'OsString', '文件名。'),
      vm('metadata', [], 'io::Result<Metadata>', '元数据。'),
      vm('file_type', [], 'io::Result<FileType>', '文件类型。')
    ]
  }),
  ReadDir: TYPE('ReadDir', {
    doc: '目录迭代器（`std::fs::ReadDir`）。',
    methods: [vmm('next', [], 'Option<io::Result<DirEntry>>', '下一个目录项。')]
  }),
  Thread: TYPE('Thread', {
    doc: '线程句柄（`std::thread::Thread`）。',
    methods: [
      vm('name', [], 'Option<&str>', '线程名称。'),
      vm('id', [], 'ThreadId', '线程 ID。'),
      vm('unpark', [], '()', '唤醒该线程。'),
      vm('thread', [], 'Thread', '当前线程的克隆。')
    ]
  }),
  Command: TYPE('Command', {
    doc: '子进程命令构造器（`std::process::Command`）。',
    assoc: [m('new', ['program: impl AsRef<OsStr>'], 'Command', '创建命令。')],
    methods: [
      vmm('arg', ['arg: impl AsRef<OsStr>'], '&mut Command', '追加一个参数。'),
      vmm('args', ['args: impl IntoIterator<Item = impl AsRef<OsStr>>'], '&mut Command', '追加多个参数。'),
      vmm('env', ['key: impl AsRef<OsStr>', 'val: impl AsRef<OsStr>'], '&mut Command', '设置环境变量。'),
      vmm('envs', ['vars: impl IntoIterator<Item = (impl AsRef<OsStr>, impl AsRef<OsStr>)>'], '&mut Command', '批量设置环境变量。'),
      vmm('env_remove', ['key: impl AsRef<OsStr>'], '&mut Command', '移除环境变量。'),
      vmm('current_dir', ['dir: impl AsRef<Path>'], '&mut Command', '设置工作目录。'),
      vmm('stdin', ['cfg: Stdio'], '&mut Command', '设置标准输入。'),
      vmm('stdout', ['cfg: Stdio'], '&mut Command', '设置标准输出。'),
      vmm('stderr', ['cfg: Stdio'], '&mut Command', '设置标准错误。'),
      vm('status', [], 'io::Result<ExitStatus>', '运行并等待退出状态。'),
      vm('output', [], 'io::Result<Output>', '运行并捕获输出。'),
      vm('spawn', [], 'io::Result<Child>', '启动子进程。')
    ]
  }),
  Child: TYPE('Child', {
    doc: '子进程句柄（`std::process::Child`）。',
    methods: [
      vm('wait', [], 'io::Result<ExitStatus>', '等待结束。'),
      vm('wait_with_output', [], 'io::Result<Output>', '等待并收集输出。'),
      vm('kill', [], 'io::Result<()>', '杀死子进程。'),
      vm('id', [], 'u32', '进程 ID。'),
      vm('try_wait', [], 'io::Result<Option<ExitStatus>>', '非阻塞检查。')
    ]
  }),
  Output: TYPE('Output', {
    doc: '命令输出（`std::process::Output`）。',
    methods: []
  }),
  ExitStatus: TYPE('ExitStatus', {
    doc: '进程退出状态（`std::process::ExitStatus`）。',
    methods: [
      vm('success', [], 'bool', '是否成功（退出码 0）。'),
      vm('code', [], 'Option<i32>', '退出码。')
    ]
  }),
  TcpListener: TYPE('TcpListener', {
    doc: 'TCP 监听器（`std::net::TcpListener`）。',
    assoc: [m('bind', ['addr: impl ToSocketAddrs'], 'io::Result<TcpListener>', '绑定地址。')],
    methods: [
      vm('accept', [], 'io::Result<(TcpStream, SocketAddr)>', '接受连接。'),
      vm('local_addr', [], 'io::Result<SocketAddr>', '本地地址。'),
      vm('incoming', [], 'Incoming', '连接迭代器。'),
      vmm('set_nonblocking', ['nonblocking: bool'], 'io::Result<()>', '设置非阻塞。')
    ]
  }),
  TcpStream: TYPE('TcpStream', {
    doc: 'TCP 流（`std::net::TcpStream`），实现 Read/Write。',
    assoc: [m('connect', ['addr: impl ToSocketAddrs'], 'io::Result<TcpStream>', '建立连接。')],
    methods: [
      vm('peer_addr', [], 'io::Result<SocketAddr>', '对端地址。'),
      vm('local_addr', [], 'io::Result<SocketAddr>', '本地地址。'),
      vmm('set_nodelay', ['nodelay: bool'], 'io::Result<()>', '设置 TCP_NODELAY。'),
      vmm('shutdown', ['how: Shutdown'], 'io::Result<()>', '关闭读/写。'),
      vmm('try_clone', [], 'io::Result<TcpStream>', '复制流句柄。')
    ],
    traits: ['Read', 'Write']
  }),
  UdpSocket: TYPE('UdpSocket', {
    doc: 'UDP 套接字（`std::net::UdpSocket`）。',
    assoc: [m('bind', ['addr: impl ToSocketAddrs'], 'io::Result<UdpSocket>', '绑定地址。')],
    methods: [
      vm('recv_from', ['buf: &mut [u8]'], 'io::Result<(usize, SocketAddr)>', '接收数据报。'),
      vm('send_to', ['buf: &[u8]', 'addr: impl ToSocketAddrs'], 'io::Result<usize>', '发送数据报。'),
      vm('connect', ['addr: impl ToSocketAddrs'], 'io::Result<()>', '连接默认对端。'),
      vm('local_addr', [], 'io::Result<SocketAddr>', '本地地址。'),
      vm('peer_addr', [], 'io::Result<SocketAddr>', '对端地址。'),
      vmm('set_nonblocking', ['nonblocking: bool'], 'io::Result<()>', '设置非阻塞。')
    ]
  }),
  SocketAddr: TYPE('SocketAddr', {
    kind: 'enum',
    doc: '套接字地址（IPv4 或 IPv6）。',
    assoc: [m('from_str', ['s: &str'], 'Result<SocketAddr, AddrParseError>', '解析地址字符串。')],
    methods: [
      vm('ip', [], 'IpAddr', 'IP 地址。'),
      vm('port', [], 'u16', '端口。'),
      vm('is_ipv4', [], 'bool', '是否 IPv4。'),
      vm('is_ipv6', [], 'bool', '是否 IPv6。')
    ]
  }),
  IpAddr: TYPE('IpAddr', {
    kind: 'enum',
    doc: 'IP 地址（IPv4 或 IPv6）。',
    methods: [
      vm('is_ipv4', [], 'bool', '是否 IPv4。'),
      vm('is_ipv6', [], 'bool', '是否 IPv6。'),
      vm('is_loopback', [], 'bool', '是否回环地址。'),
      vm('is_multicast', [], 'bool', '是否多播。'),
      vm('to_string', [], 'String', '字符串表示。')
    ]
  }),
  OsStr: TYPE('OsStr', {
    doc: '操作系统字符串（`std::ffi::OsStr`）。',
    methods: [
      vm('to_str', [], 'Option<&str>', 'UTF-8 视图。'),
      vm('to_string_lossy', [], 'Cow<str>', '有损字符串。'),
      vm('len', [], 'usize', '字节长度。'),
      vm('is_empty', [], 'bool', '是否为空。'),
      vm('to_os_string', [], 'OsString', '复制为 OsString。'),
      vm('to_string_lossy', [], 'Cow<str>', '有损 UTF-8。')
    ]
  }),
  OsString: TYPE('OsString', {
    doc: '拥有所有权的操作系统字符串（`std::ffi::OsString`）。',
    assoc: [m('new', [], 'OsString', '创建空 OsString。')],
    methods: [
      vm('to_str', [], 'Option<&str>', 'UTF-8 视图。'),
      vm('to_string_lossy', [], 'Cow<str>', '有损字符串。'),
      vm('into_string', [], 'Result<String, OsString>', '转为 String，失败返回原值。'),
      vm('as_os_str', [], '&OsStr', '借用为 OsStr。'),
      vm('len', [], 'usize', '字节长度。'),
      vm('is_empty', [], 'bool', '是否为空。'),
      vmm('push', ['s: impl AsRef<OsStr>'], '()', '追加。'),
      vmm('clear', [], '()', '清空。')
    ]
  }),
  CStr: TYPE('CStr', {
    doc: '以 NUL 结尾的 C 字符串（`std::ffi::CStr`）。',
    assoc: [m('from_bytes_with_nul', ['bytes: &[u8]'], 'Result<&CStr, FromBytesWithNulError>', '从含 NUL 的字节构造。')],
    methods: [
      vm('to_str', [], 'Result<&str, Utf8Error>', 'UTF-8 视图。'),
      vm('to_string_lossy', [], 'Cow<str>', '有损字符串。'),
      vm('to_bytes', [], '&[u8]', '不含结尾 NUL 的字节。'),
      vm('to_bytes_with_nul', [], '&[u8]', '含结尾 NUL 的字节。'),
      vm('as_ptr', [], '*const c_char', '裸指针。')
    ]
  }),
  CString: TYPE('CString', {
    doc: '拥有所有权的 C 字符串（`std::ffi::CString`）。',
    assoc: [
      m('new', ['t: impl Into<Vec<u8>>'], 'Result<CString, NulError>', '从字节构造并检查 NUL。'),
      m('from_vec', ['t: Vec<u8>'], 'Result<CString, NulError>', '从 Vec 构造。')
    ],
    methods: [
      vm('as_c_str', [], '&CStr', '借用为 CStr。'),
      vm('into_string', [], 'Result<String, IntoStringError>', '转为 String。'),
      vm('into_bytes', [], 'Vec<u8>', '取出字节。'),
      vm('as_bytes', [], '&[u8]', '字节视图。'),
      vm('as_bytes_with_nul', [], '&[u8]', '含 NUL 的字节。')
    ]
  }),
  Stdin: TYPE('Stdin', {
    doc: '标准输入句柄。',
    methods: [
      vm('read_line', ['buf: &mut String'], 'io::Result<usize>', '读一行。'),
      vm('lines', [], 'Lines<StdinLock>', '按行迭代。'),
      vm('lock', [], 'StdinLock', '加锁读取。')
    ]
  }),
  Stdout: TYPE('Stdout', {
    doc: '标准输出句柄。',
    methods: [vm('lock', [], 'StdoutLock', '加锁写入。')],
    traits: ['Write']
  }),
  Stderr: TYPE('Stderr', {
    doc: '标准错误句柄。',
    methods: [vm('lock', [], 'StderrLock', '加锁写入。')],
    traits: ['Write']
  }),
  Cursor: TYPE('Cursor', {
    generics: ['T'],
    doc: '基于内存缓冲区的 Read/Write/Seek 适配器。',
    assoc: [
      m('new', ['inner: T'], 'Cursor<T>', '包装缓冲区。'),
      m('into_inner', ['self'], 'T', '取出内部缓冲区。')
    ],
    methods: [
      vm('position', [], 'u64', '当前位置。'),
      vmm('set_position', ['pos: u64'], '()', '设置位置。'),
      vm('get_ref', [], '&T', '内部缓冲区引用。'),
      vm('get_mut', [], '&mut T', '内部缓冲区可变引用。')
    ],
    traits: ['Read', 'Write', 'Seek']
  }),
  Once: TYPE('Once', {
    doc: '一次性初始化原语。',
    assoc: [m('new', [], 'Once', '创建 Once。')],
    methods: [
      vm('call_once', ['f: impl FnOnce()'], '()', '只执行一次。'),
      vm('is_completed', [], 'bool', '是否已执行。')
    ]
  }),
  OnceLock: TYPE('OnceLock', {
    generics: ['T'],
    doc: '线程安全的一次性初始化容器，适合全局配置。',
    assoc: [m('new', [], 'OnceLock<T>', '创建空容器。')],
    methods: [
      vm('get', [], 'Option<&T>', '获取已初始化的值。'),
      vmm('set', ['value: T'], 'Result<(), T>', '设置值，已设置则返回 Err。'),
      vm('get_or_init', ['f: impl FnOnce() -> T'], '&T', '获取或初始化。'),
      vm('get_or_try_init', ['f: impl FnOnce() -> Result<T, E>'], 'Result<&T, E>', '可失败地获取或初始化。'),
      cm('into_inner', [], 'Option<T>', '取出值。')
    ]
  }),
  SystemTimeError: TYPE('SystemTimeError', {
    doc: '系统时间比较错误。',
    methods: [vm('duration', [], 'Duration', '错误对应的时间差。')]
  }),
  Range: TYPE('Range', {
    generics: ['Idx'],
    doc: '左闭右开区间 `start..end`。',
    methods: [
      vm('contains', ['item: &Idx'], 'bool', '是否包含。'),
      vm('is_empty', [], 'bool', '是否为空。'),
      vm('start_bound', [], 'Bound<&Idx>', '起始边界。'),
      vm('end_bound', [], 'Bound<&Idx>', '结束边界。')
    ]
  }),
  RangeInclusive: TYPE('RangeInclusive', {
    generics: ['Idx'],
    doc: '闭区间 `start..=end`。',
    methods: [
      vm('contains', ['item: &Idx'], 'bool', '是否包含。'),
      vm('is_empty', [], 'bool', '是否为空。'),
      vm('start', [], '&Idx', '起始值。'),
      vm('end', [], '&Idx', '结束值。'),
      vm('into_inner', [], '(Idx, Idx)', '取出边界。')
    ]
  })
});

// Common trait method sets. Types can opt into these via their `traits` list
// (project types get the list from impl blocks) or by implementing them.
const TRAITS = {
  Iterator: TYPE('Iterator', { kind: 'trait', doc: '迭代器 Trait：提供 map/filter/collect 等适配器。', methods: ITERATOR_METHODS }),
  IntoIterator: TYPE('IntoIterator', {
    kind: 'trait',
    doc: '可转换为迭代器的类型。',
    assoc: [m('into_iter', ['self'], 'Self::IntoIter', '转换为迭代器。')]
  }),
  FromIterator: TYPE('FromIterator', {
    kind: 'trait',
    doc: '可从迭代器构造的类型。',
    assoc: [m('from_iter', ['iter: impl IntoIterator<Item = A>'], 'Self', '从迭代器构造。')]
  }),
  Read: TYPE('Read', { kind: 'trait', doc: '字节读取 Trait。', methods: READER_METHODS }),
  Write: TYPE('Write', { kind: 'trait', doc: '字节写入 Trait。', methods: WRITER_METHODS }),
  BufRead: TYPE('BufRead', { kind: 'trait', doc: '带缓冲读取 Trait。', methods: BUFREAD_METHODS }),
  Seek: TYPE('Seek', { kind: 'trait', doc: '可定位读取 Trait。', methods: SEEK_METHODS }),
  Future: TYPE('Future', { kind: 'trait', doc: '异步计算。', methods: FUTURE_METHODS }),
  Display: TYPE('Display', { kind: 'trait', doc: '面向用户的格式化。', methods: [vm('fmt', ["f: &mut Formatter<'_>"], 'fmt::Result', '写入格式化结果。')] }),
  Debug: TYPE('Debug', { kind: 'trait', doc: '调试格式化（`{:?}`）。', methods: [vm('fmt', ["f: &mut Formatter<'_>"], 'fmt::Result', '写入调试格式。')] }),
  Error: TYPE('Error', { kind: 'trait', doc: '错误 Trait。', methods: [vm('source', [], 'Option<&(dyn Error + \'static)>', '底层错误源。'), vm('description', [], '&str', '已弃用的简短描述。')] }),
  Deref: TYPE('Deref', { kind: 'trait', doc: '解引用强制转换。', methods: [vm('deref', [], '&Self::Target', '解引用到目标类型。')] }),
  Index: TYPE('Index', { kind: 'trait', doc: '索引访问 Trait。', methods: [vm('index', ['index: Self::Input'], '&Self::Output', '索引访问。')] })
};

const UNIVERSAL_METHODS = [
  m('clone', ['&self'], 'Self', '克隆当前值（需实现 `Clone`）。'),
  m('to_owned', ['&self'], 'Self', '获取拥有所有权的副本（`ToOwned`）。'),
  m('to_string', ['&self'], 'String', '格式化为 `String`（需实现 `Display` 或 `ToString`）。'),
  m('as_ref', ['&self'], '&Self::Target', '转换为引用视图（`AsRef`）。'),
  m('as_mut', ['&mut self'], '&mut Self::Target', '转换为可变引用视图（`AsMut`）。'),
  m('borrow', ['&self'], '&Self::Borrowed', '借用（`Borrow`）。'),
  m('borrow_mut', ['&mut self'], '&mut Self::Borrowed', '可变借用（`BorrowMut`）。'),
  m('eq', ['&self', 'other: &Self'], 'bool', '相等比较（`PartialEq`）。'),
  m('ne', ['&self', 'other: &Self'], 'bool', '不等比较。'),
  m('cmp', ['&self', 'other: &Self'], 'Ordering', '全序比较（`Ord`）。'),
  m('partial_cmp', ['&self', 'other: &Self'], 'Option<Ordering>', '偏序比较（`PartialOrd`）。'),
  m('lt', ['&self', 'other: &Self'], 'bool', '小于比较。'),
  m('le', ['&self', 'other: &Self'], 'bool', '小于等于比较。'),
  m('gt', ['&self', 'other: &Self'], 'bool', '大于比较。'),
  m('ge', ['&self', 'other: &Self'], 'bool', '大于等于比较。'),
  m('hash', ['&self', 'state: &mut H'], '()', '写入哈希（`Hash`）。'),
  m('into', ['self'], 'T', '转换为目标类型（`Into`）。'),
  m('try_into', ['self'], 'Result<T, Self::Error>', '可失败转换（`TryInto`）。'),
  m('type_name', ['&self'], '&str', '类型名称（调试用，不保证稳定）。')
];

const TYPE_NAMES = Object.keys(TYPES);

/** Look up a type in the built-in KB. */
function getType(name) {
  if (!name) return null;
  const norm = normalizeType(name);
  return TYPES[norm.base] || TYPES[String(name).replace(/^r#/, '')] || null;
}

function getTrait(name) {
  if (!name) return null;
  const norm = normalizeType(name);
  return TRAITS[norm.base] || TRAITS[String(name).replace(/^r#/, '')] || null;
}

/**
 * Collect methods for a normalized receiver type, including deref targets and
 * universal trait methods. `index` is optional and provides project types.
 */
function methodsFor(type, index, options = {}) {
  const { includeUniversal = true, includeTraits = true } = options;
  const out = [];
  const seen = new Set();
  const visited = new Set();

  const add = (method, owner, source) => {
    if (!method || !method.name || seen.has(method.name)) return;
    seen.add(method.name);
    out.push({ ...method, owner, source });
  };

  const visit = (t, depth) => {
    if (depth > 4 || !t) return;
    const normalized = typeof t === 'string' ? normalizeType(t) : t;
    const n = normalized.base;
    if (!n || visited.has(n)) return;
    visited.add(n);

    const kb = getType(normalized.base) || getTrait(normalized.base);
    if (kb) {
      for (const method of kb.methods || []) add(method, kb.name, 'stdlib');
      if (includeTraits) {
        for (const traitName of kb.traits || []) {
          const trait = getTrait(traitName);
          if (trait) for (const method of trait.methods || []) add(method, trait.name, 'trait');
        }
      }
      if (kb.derefTo) {
        const target = derefTarget(kb.derefTo, normalized);
        if (target) visit(target, depth + 1);
      }
      return;
    }

    // Project type from the workspace index.
    const projectType = index && index.getType ? index.getType(normalized.base) : null;
    if (projectType) {
      for (const method of projectType.methods || []) add(method, projectType.name, 'project');
      if (includeTraits) {
        for (const traitName of projectType.traits || []) {
          const trait = getTrait(traitName);
          if (trait) for (const method of trait.methods || []) add(method, trait.name, 'trait');
        }
      }
      if (projectType.derefTo) visit(projectType.derefTo, depth + 1);
    }
  };

  visit(type, 0);

  if (includeUniversal) {
    for (const method of UNIVERSAL_METHODS) add(method, '通用', 'universal');
  }
  return out;
}

function derefTarget(deref, normalized) {
  if (!deref) return null;
  if (deref.startsWith('$')) {
    const idx = parseInt(deref.slice(1), 10);
    let target = (normalized.args || [])[idx];
    // Cow<'a, B> stores a lifetime as the first generic argument.
    if (target && /^'/.test(String(target).trim())) target = (normalized.args || [])[idx + 1];
    return target || null;
  }
  return deref;
}

/** Associated functions/constants/enum variants for a type. */
function assocFor(type, index) {
  const base = typeof type === 'string' ? type : type.base;
  const out = [];
  const seen = new Set();
  const add = (item, owner) => {
    if (!item || !item.name || seen.has(item.name)) return;
    seen.add(item.name);
    out.push({ ...item, owner });
  };
  const kb = getType(base);
  if (kb) {
    for (const item of kb.assoc || []) add(item, kb.name);
    for (const variant of kb.variants || []) {
      add({ name: variant, kind: 'variant', doc: `枚举变体 \`${base}::${variant}\`。` }, kb.name);
    }
  }
  const projectType = index && index.getType ? index.getType(base) : null;
  if (projectType) {
    for (const item of projectType.assoc || []) add(item, projectType.name);
    for (const field of projectType.fields || []) {
      // Named struct fields are not path items; skip.
      void field;
    }
    for (const variant of projectType.variants || []) {
      add({ name: variant.name, kind: 'variant', doc: variant.doc || `枚举变体 \`${base}::${variant.name}\`。`, fields: variant.fields }, projectType.name);
    }
  }
  return out;
}

/** Parse a `std::...` path into module items, or null. */
function stdModule(path) {
  const segments = String(path).split('::').filter(Boolean);
  if (!segments.length) return null;
  const root = segments[0];
  if (!['std', 'core', 'alloc'].includes(root)) return null;
  const key = segments.join('::');
  if (STD_MODULES[key]) return STD_MODULES[key];
  // Map core/alloc paths onto the shared std tree when possible.
  const alt = 'std::' + segments.slice(1).join('::');
  return STD_MODULES[alt] || null;
}

function stdRoot(root) {
  return STD_MODULES[root] || STD_MODULES[`std::${root}`] || null;
}

module.exports = {
  TYPES,
  TRAITS,
  UNIVERSAL_METHODS,
  getType,
  getTrait,
  methodsFor,
  assocFor,
  stdModule,
  stdRoot,
  STD_MODULES: null // assigned below
};

// ---------------------------------------------------------------------------
// Module tree (completion for `std::`, `use std::collections::`, path menus).
// ---------------------------------------------------------------------------

const item = (name, kind = 'struct', doc = '', extra = {}) => ({ name, kind, doc, ...extra });
const fnItem = (name, sig, params, ret, doc) => ({
  name,
  kind: 'function',
  sig,
  params,
  ret,
  doc
});
const macroItem = (name, doc) => ({ name, kind: 'macro', doc });
const modItem = (name, doc = '') => ({ name, kind: 'module', doc });

const STD_MODULES = {
  std: {
    doc: 'Rust 标准库：集合、IO、并发、路径、时间、格式化等。',
    items: [
      modItem('collections'),
      modItem('env'),
      modItem('fs'),
      modItem('io'),
      modItem('net'),
      modItem('path'),
      modItem('process'),
      modItem('sync'),
      modItem('thread'),
      modItem('time'),
      modItem('fmt'),
      modItem('mem'),
      modItem('ptr'),
      modItem('cmp'),
      modItem('ops'),
      modItem('convert'),
      modItem('borrow'),
      modItem('hash'),
      modItem('iter'),
      modItem('num'),
      modItem('ffi'),
      modItem('os'),
      modItem('any'),
      modItem('error'),
      modItem('panic'),
      modItem('hint'),
      modItem('future'),
      modItem('task'),
      modItem('marker'),
      modItem('rc'),
      modItem('cell'),
      modItem('string'),
      modItem('vec'),
      modItem('option'),
      modItem('result'),
      modItem('boxed'),
      modItem('slice'),
      modItem('str'),
      modItem('array'),
      modItem('primitive'),
      modItem('prelude')
    ]
  },
  core: {
    doc: '核心库：不依赖操作系统，适用于 no_std。',
    items: [
      modItem('any'), modItem('array'), modItem('ascii'), modItem('borrow'),
      modItem('cell'), modItem('char'), modItem('clone'), modItem('cmp'),
      modItem('convert'), modItem('default'), modItem('ffi'), modItem('fmt'),
      modItem('future'), modItem('hash'), modItem('hint'), modItem('iter'),
      modItem('marker'), modItem('mem'), modItem('num'), modItem('ops'),
      modItem('option'), modItem('panic'), modItem('pin'), modItem('primitive'),
      modItem('ptr'), modItem('result'), modItem('slice'), modItem('str'),
      modItem('task'), modItem('time'), modItem('tuple')
    ]
  },
  alloc: {
    doc: '分配库：在 no_std + alloc 环境中提供 Vec/String/Rc 等。',
    items: [
      modItem('borrow'), modItem('boxed'), modItem('collections'), modItem('ffi'),
      modItem('fmt'), modItem('rc'), modItem('slice'), modItem('str'),
      modItem('string'), modItem('sync'), modItem('vec')
    ]
  },
  'std::collections': {
    doc: '常用集合类型。',
    items: [
      item('HashMap', 'struct', '哈希键值映射，键需 Eq + Hash。'),
      item('HashSet', 'struct', '哈希集合，元素需 Eq + Hash。'),
      item('BTreeMap', 'struct', '有序键值映射，键需 Ord。'),
      item('BTreeSet', 'struct', '有序集合，元素需 Ord。'),
      item('VecDeque', 'struct', '双端队列。'),
      item('BinaryHeap', 'struct', '二叉最大堆。'),
      item('LinkedList', 'struct', '双向链表。'),
      modItem('hash_map'), modItem('hash_set'), modItem('btree_map'),
      modItem('btree_set'), modItem('vec_deque'), modItem('binary_heap'),
      modItem('linked_list')
    ]
  },
  'std::collections::hash_map': {
    doc: 'HashMap 相关类型。',
    items: [item('HashMap'), item('Entry', 'enum', 'Entry API。'), item('Keys'), item('Values'), item('Iter'), item('IterMut'), item('IntoIter'), item('Drain')]
  },
  'std::collections::hash_set': {
    doc: 'HashSet 相关类型。',
    items: [item('HashSet'), item('Iter'), item('IntoIter'), item('Drain')]
  },
  'std::collections::btree_map': {
    doc: 'BTreeMap 相关类型。',
    items: [item('BTreeMap'), item('Entry', 'enum', 'Entry API。'), item('Keys'), item('Values'), item('Range'), item('Iter'), item('IntoIter')]
  },
  'std::collections::btree_set': {
    doc: 'BTreeSet 相关类型。',
    items: [item('BTreeSet'), item('Iter'), item('Range'), item('IntoIter')]
  },
  'std::collections::vec_deque': {
    doc: 'VecDeque 相关类型。',
    items: [item('VecDeque'), item('Iter'), item('IterMut'), item('IntoIter'), item('Drain'), item('Range')]
  },
  'std::collections::binary_heap': {
    doc: 'BinaryHeap 相关类型。',
    items: [item('BinaryHeap'), item('Drain'), item('IntoIter'), item('PeekMut')]
  },
  'std::collections::linked_list': {
    doc: 'LinkedList 相关类型。',
    items: [item('LinkedList'), item('Iter'), item('IterMut'), item('IntoIter')]
  },
  'std::env': {
    doc: '进程环境：命令行参数、环境变量、当前目录。',
    items: [
      fnItem('args', 'pub fn args() -> Args', [], 'Args', '返回命令行参数迭代器（含程序名，UTF-8 丢失时 panic）。'),
      fnItem('args_os', 'pub fn args_os() -> ArgsOs', [], 'ArgsOs', '返回 OsString 参数迭代器。'),
      fnItem('var', 'pub fn var<K: AsRef<OsStr>>(key: K) -> Result<String, VarError>', ['key: K'], 'Result<String, VarError>', '读取环境变量（非 UTF-8 报错）。'),
      fnItem('var_os', 'pub fn var_os<K: AsRef<OsStr>>(key: K) -> Option<OsString>', ['key: K'], 'Option<OsString>', '读取环境变量为 OsString。'),
      fnItem('set_var', 'pub unsafe fn set_var<K: AsRef<OsStr>, V: AsRef<OsStr>>(key: K, value: V)', ['key: K', 'value: V'], '()', '设置环境变量（Rust 2024 中为 unsafe）。'),
      fnItem('remove_var', 'pub unsafe fn remove_var<K: AsRef<OsStr>>(key: K)', ['key: K'], '()', '移除环境变量（Rust 2024 中为 unsafe）。'),
      fnItem('current_dir', 'pub fn current_dir() -> io::Result<PathBuf>', [], 'io::Result<PathBuf>', '当前工作目录。'),
      fnItem('set_current_dir', 'pub fn set_current_dir<P: AsRef<Path>>(path: P) -> io::Result<()>', ['path: P'], 'io::Result<()>', '设置当前工作目录。'),
      fnItem('temp_dir', 'pub fn temp_dir() -> PathBuf', [], 'PathBuf', '系统临时目录。'),
      fnItem('home_dir', 'pub fn home_dir() -> Option<PathBuf>', [], 'Option<PathBuf>', '用户主目录。'),
      fnItem('split_paths', 'pub fn split_paths<T: AsRef<OsStr>>(unparsed: T) -> SplitPaths', ['unparsed: T'], 'SplitPaths', '按平台 PATH 分隔符拆分。'),
      fnItem('join_paths', 'pub fn join_paths<I, T>(paths: I) -> Result<OsString, JoinPathsError>', ['paths: I'], 'Result<OsString, JoinPathsError>', '按平台规则拼接 PATH。'),
      item('Args', 'struct', '命令行参数迭代器。'),
      item('ArgsOs'),
      item('VarError', 'enum', '环境变量读取错误。'),
      modItem('consts', '编译期环境常量（如 `env::consts::OS`）。')
    ]
  },
  'std::env::consts': {
    doc: '编译目标常量。',
    items: [
      item('ARCH', 'constant', '目标 CPU 架构字符串。'),
      item('FAMILY', 'constant', '目标家族。'),
      item('OS', 'constant', '目标操作系统。'),
      item('DLL_PREFIX', 'constant', '动态库前缀。'),
      item('DLL_SUFFIX', 'constant', '动态库后缀。'),
      item('EXE_SUFFIX', 'constant', '可执行文件后缀。'),
      item('EXE_EXTENSION', 'constant', '可执行文件扩展名（不含点）。')
    ]
  },
  'std::fs': {
    doc: '文件系统操作：读写文件、目录、元数据、权限。',
    items: [
      item('File', 'struct', '文件句柄。'),
      item('OpenOptions', 'struct', '细化打开方式。'),
      item('Metadata', 'struct', '文件元数据。'),
      item('Permissions', 'struct', '文件权限。'),
      item('DirEntry', 'struct', '目录项。'),
      item('ReadDir', 'struct', '目录迭代器。'),
      fnItem('read', 'pub fn read<P: AsRef<Path>>(path: P) -> io::Result<Vec<u8>>', ['path: P'], 'io::Result<Vec<u8>>', '读取整个文件为字节向量。'),
      fnItem('read_to_string', 'pub fn read_to_string<P: AsRef<Path>>(path: P) -> io::Result<String>', ['path: P'], 'io::Result<String>', '读取整个文件为 String。'),
      fnItem('write', 'pub fn write<P: AsRef<Path>, C: AsRef<[u8]>>(path: P, contents: C) -> io::Result<()>', ['path: P', 'contents: C'], 'io::Result<()>', '写入字节（创建/截断文件）。'),
      fnItem('copy', 'pub fn copy<P: AsRef<Path>, Q: AsRef<Path>>(from: P, to: Q) -> io::Result<u64>', ['from: P', 'to: Q'], 'io::Result<u64>', '复制文件，返回字节数。'),
      fnItem('rename', 'pub fn rename<P: AsRef<Path>, Q: AsRef<Path>>(from: P, to: Q) -> io::Result<()>', ['from: P', 'to: Q'], 'io::Result<()>', '重命名/移动文件或目录。'),
      fnItem('remove_file', 'pub fn remove_file<P: AsRef<Path>>(path: P) -> io::Result<()>', ['path: P'], 'io::Result<()>', '删除文件。'),
      fnItem('create_dir', 'pub fn create_dir<P: AsRef<Path>>(path: P) -> io::Result<()>', ['path: P'], 'io::Result<()>', '创建单层目录。'),
      fnItem('create_dir_all', 'pub fn create_dir_all<P: AsRef<Path>>(path: P) -> io::Result<()>', ['path: P'], 'io::Result<()>', '递归创建目录。'),
      fnItem('remove_dir', 'pub fn remove_dir<P: AsRef<Path>>(path: P) -> io::Result<()>', ['path: P'], 'io::Result<()>', '删除空目录。'),
      fnItem('remove_dir_all', 'pub fn remove_dir_all<P: AsRef<Path>>(path: P) -> io::Result<()>', ['path: P'], 'io::Result<()>', '递归删除目录。'),
      fnItem('read_dir', 'pub fn read_dir<P: AsRef<Path>>(path: P) -> io::Result<ReadDir>', ['path: P'], 'io::Result<ReadDir>', '读取目录项。'),
      fnItem('metadata', 'pub fn metadata<P: AsRef<Path>>(path: P) -> io::Result<Metadata>', ['path: P'], 'io::Result<Metadata>', '读取元数据（跟随符号链接）。'),
      fnItem('symlink_metadata', 'pub fn symlink_metadata<P: AsRef<Path>>(path: P) -> io::Result<Metadata>', ['path: P'], 'io::Result<Metadata>', '读取元数据（不跟随符号链接）。'),
      fnItem('canonicalize', 'pub fn canonicalize<P: AsRef<Path>>(path: P) -> io::Result<PathBuf>', ['path: P'], 'io::Result<PathBuf>', '规范化绝对路径。'),
      fnItem('set_permissions', 'pub fn set_permissions<P: AsRef<Path>>(path: P, perm: Permissions) -> io::Result<()>', ['path: P', 'perm: Permissions'], 'io::Result<()>', '设置权限。')
    ]
  },
  'std::io': {
    doc: '同步 IO：Read/Write/BufRead/Seek Trait，以及标准输入输出。',
    items: [
      item('Read', 'trait', '字节读取 Trait。'),
      item('Write', 'trait', '字节写入 Trait。'),
      item('BufRead', 'trait', '缓冲读取 Trait。'),
      item('Seek', 'trait', '可定位读取 Trait。'),
      item('BufReader', 'struct', '带缓冲读取器。'),
      item('BufWriter', 'struct', '带缓冲写入器。'),
      item('Cursor', 'struct', '基于内存缓冲区的读写器。'),
      item('Error', 'struct', 'IO 错误。'),
      item('ErrorKind', 'enum', 'IO 错误类别。'),
      item('Result', 'type', '`Result<T, io::Error>` 别名。'),
      item('IoSlice', 'struct', '分散写缓冲区。'),
      item('IoSliceMut', 'struct', '分散读缓冲区。'),
      fnItem('stdin', 'pub fn stdin() -> Stdin', [], 'Stdin', '标准输入句柄。'),
      fnItem('stdout', 'pub fn stdout() -> Stdout', [], 'Stdout', '标准输出句柄。'),
      fnItem('stderr', 'pub fn stderr() -> Stderr', [], 'Stderr', '标准错误句柄。'),
      fnItem('read_to_string', 'pub fn read_to_string<R: Read>(reader: R) -> io::Result<String>', ['reader: R'], 'io::Result<String>', '从 reader 读取全部内容为 String。'),
      fnItem('copy', 'pub fn copy<R: Read, W: Write>(reader: R, writer: &mut W) -> io::Result<u64>', ['reader: R', 'writer: &mut W'], 'io::Result<u64>', '复制所有字节。'),
      fnItem('empty', 'pub fn empty() -> Empty', [], 'Empty', '空的读取器。'),
      fnItem('sink', 'pub fn sink() -> Sink', [], 'Sink', '丢弃所有写入的 writer。'),
      fnItem('repeat', 'pub fn repeat(byte: u8) -> Repeat', ['byte: u8'], 'Repeat', '无限重复字节的读取器。')
    ]
  },
  'std::io::ErrorKind': {
    doc: 'IO 错误类别。',
    items: [
      item('NotFound', 'variant', '文件/路径不存在。'),
      item('PermissionDenied', 'variant', '权限不足。'),
      item('AlreadyExists', 'variant', '目标已存在。'),
      item('WouldBlock', 'variant', '非阻塞操作暂时无法完成。'),
      item('InvalidInput', 'variant', '参数非法。'),
      item('UnexpectedEof', 'variant', '读取提前遇到 EOF。'),
      item('TimedOut', 'variant', '操作超时。'),
      item('Interrupted', 'variant', '被信号中断。'),
      item('Other', 'variant', '其他错误。')
    ]
  },
  'std::net': {
    doc: 'TCP/UDP 网络类型。',
    items: [
      item('TcpListener'), item('TcpStream'), item('UdpSocket'), item('SocketAddr'), item('SocketAddrV4'), item('SocketAddrV6'), item('IpAddr'), item('Ipv4Addr'), item('Ipv6Addr'), item('Shutdown', 'enum'), item('ToSocketAddrs', 'trait')
    ]
  },
  'std::path': {
    doc: '跨平台路径类型。',
    items: [item('Path', 'struct', '路径借用。'), item('PathBuf', 'struct', '拥有所有权的路径。'), item('Component', 'enum', '路径组件。'), item('Components'), item('Ancestors'), item('Display'), item('StripPrefixError'), item('Prefix', 'enum', 'Windows 路径前缀。')]
  },
  'std::process': {
    doc: '进程启动与退出。',
    items: [
      item('Command', 'struct', '命令构造器。'),
      item('Child', 'struct', '子进程句柄。'),
      item('Stdio', 'struct', '子进程标准 IO 配置。'),
      item('Output', 'struct', '命令输出。'),
      item('ExitStatus', 'struct', '退出状态。'),
      item('ExitCode', 'struct', '退出码。'),
      fnItem('exit', 'pub fn exit(code: i32) -> !', ['code: i32'], '!', '立即以指定状态码退出。'),
      fnItem('abort', 'pub fn abort() -> !', [], '!', '立即异常终止进程。'),
      fnItem('id', 'pub fn id() -> u32', [], 'u32', '当前进程 ID。')
    ]
  },
  'std::sync': {
    doc: '同步原语：Arc、Mutex、RwLock、channel、原子类型。',
    items: [
      item('Arc'), item('Mutex'), item('RwLock'), item('MutexGuard'), item('RwLockReadGuard'), item('RwLockWriteGuard'),
      item('Weak'), item('Once'), item('OnceLock'), item('LazyLock'), item('Condvar'), item('Barrier'),
      modItem('atomic'), modItem('mpsc'), item('mpsc', 'module', '多生产者单消费者通道。')
    ]
  },
  'std::sync::mpsc': {
    doc: '多生产者单消费者通道。',
    items: [
      fnItem('channel', 'pub fn channel<T>() -> (Sender<T>, Receiver<T>)', [], '(Sender<T>, Receiver<T>)', '创建无界通道。'),
      fnItem('sync_channel', 'pub fn sync_channel<T>(bound: usize) -> (SyncSender<T>, Receiver<T>)', ['bound: usize'], '(SyncSender<T>, Receiver<T>)', '创建有界同步通道。'),
      item('Sender'), item('SyncSender'), item('Receiver'), item('TryRecvError', 'enum'), item('RecvError', 'struct'), item('RecvTimeoutError', 'enum'), item('SendError', 'struct')
    ]
  },
  'std::sync::atomic': {
    doc: '无锁原子类型。',
    items: [
      item('AtomicBool'), item('AtomicUsize'), item('AtomicIsize'), item('AtomicU8'), item('AtomicU16'), item('AtomicU32'), item('AtomicU64'), item('AtomicI8'), item('AtomicI16'), item('AtomicI32'), item('AtomicI64'), item('Ordering', 'enum', '内存顺序：Relaxed/Acquire/Release/AcqRel/SeqCst。')
    ]
  },
  'std::thread': {
    doc: '线程创建、睡眠与作用域线程。',
    items: [
      item('Thread'), item('ThreadId'), item('Builder'), item('Scope'), item('ScopedJoinHandle'),
      fnItem('spawn', 'pub fn spawn<F, T>(f: F) -> JoinHandle<T>', ['f: F'], 'JoinHandle<T>', '创建新线程。'),
      fnItem('spawn_scoped', 'pub fn spawn_scoped<\'scope, F, T>(s: &\'scope Scope<\'scope>, f: F) -> ScopedJoinHandle<\'scope, T>', ['scope: &Scope', 'f: F'], 'ScopedJoinHandle<T>', '在作用域内创建线程。'),
      fnItem('scope', 'pub fn scope<\'scope, F, T>(f: F) -> T', ['f: F'], 'T', '创建作用域线程组并等待全部结束。'),
      fnItem('sleep', 'pub fn sleep(dur: Duration)', ['dur: Duration'], '()', '当前线程睡眠。'),
      fnItem('sleep_ms', 'pub fn sleep_ms(millis: u64)', ['millis: u64'], '()', '睡眠指定毫秒（旧 API）。'),
      fnItem('yield_now', 'pub fn yield_now()', [], '()', '让出 CPU 时间片。'),
      fnItem('current', 'pub fn current() -> Thread', [], 'Thread', '当前线程句柄。'),
      fnItem('park', 'pub fn park()', [], '()', '阻塞当前线程直到被唤醒。'),
      fnItem('park_timeout', 'pub fn park_timeout(dur: Duration)', ['dur: Duration'], '()', '带超时的 park。'),
      fnItem('available_parallelism', 'pub fn available_parallelism() -> io::Result<NonZeroUsize>', [], 'io::Result<NonZeroUsize>', '可用并行度提示。')
    ]
  },
  'std::time': {
    doc: '时间测量与系统时钟。',
    items: [
      item('Duration'), item('Instant'), item('SystemTime'), item('SystemTimeError'), item('TryFromFloatSecsError'),
      item('UNIX_EPOCH', 'constant', 'Unix 纪元（1970-01-01）。')
    ]
  },
  'std::fmt': {
    doc: '格式化 Trait 与工具。',
    items: [
      item('Display', 'trait'), item('Debug', 'trait'), item('Formatter'), item('Arguments'), item('Error', 'struct'), item('Write', 'trait'), item('Result', 'type'), item('Alignment', 'enum'), item('Formatter'), item('UpperHex', 'trait'), item('LowerHex', 'trait'), item('Binary', 'trait'), item('Octal', 'trait')
    ]
  },
  'std::mem': {
    doc: '内存操作工具。',
    items: [
      fnItem('swap', 'pub fn swap<T>(x: &mut T, y: &mut T)', ['x: &mut T', 'y: &mut T'], '()', '交换两个值。'),
      fnItem('replace', 'pub fn replace<T>(dest: &mut T, src: T) -> T', ['dest: &mut T', 'src: T'], 'T', '替换并返回旧值。'),
      fnItem('take', 'pub fn take<T: Default>(dest: &mut T) -> T', ['dest: &mut T'], 'T', '取出值并留下默认值。'),
      fnItem('drop', 'pub fn drop<T>(_x: T)', ['_x: T'], '()', '显式丢弃值。'),
      fnItem('forget', 'pub fn forget<T>(t: T)', ['t: T'], '()', '忘记值（不运行析构）。'),
      fnItem('size_of', 'pub const fn size_of<T>() -> usize', [], 'usize', '类型大小（字节）。'),
      fnItem('size_of_val', 'pub fn size_of_val<T: ?Sized>(val: &T) -> usize', ['val: &T'], 'usize', '值大小。'),
      fnItem('align_of', 'pub const fn align_of<T>() -> usize', [], 'usize', '类型对齐。'),
      fnItem('needs_drop', 'pub const fn needs_drop<T>() -> bool', [], 'bool', '类型是否需要析构。'),
      fnItem('transmute', 'pub const unsafe fn transmute<Src, Dst>(src: Src) -> Dst', ['src: Src'], 'Dst', '按位重解释（unsafe）。'),
      item('ManuallyDrop'), item('MaybeUninit')
    ]
  },
  'std::ptr': {
    doc: '裸指针操作。',
    items: [
      fnItem('null', 'pub const fn null<T>() -> *const T', [], '*const T', '空指针。'),
      fnItem('null_mut', 'pub const fn null_mut<T>() -> *mut T', [], '*mut T', '可变空指针。'),
      fnItem('addr_of', 'pub const fn addr_of<T>(place: T) -> *const T', ['place: T'], '*const T', '获取地址而不创建引用。'),
      fnItem('addr_of_mut', 'pub const fn addr_of_mut<T>(place: T) -> *mut T', ['place: T'], '*mut T', '获取可变地址。'),
      fnItem('read', 'pub const unsafe fn read<T>(src: *const T) -> T', ['src: *const T'], 'T', '读取值（unsafe）。'),
      fnItem('write', 'pub const unsafe fn write<T>(dst: *mut T, src: T)', ['dst: *mut T', 'src: T'], '()', '写入值（unsafe）。'),
      fnItem('copy', 'pub const unsafe fn copy<T>(src: *const T, dst: *mut T, count: usize)', ['src: *const T', 'dst: *mut T', 'count: usize'], '()', '复制 count 个值（unsafe）。'),
      fnItem('swap', 'pub const unsafe fn swap<T>(x: *mut T, y: *mut T)', ['x: *mut T', 'y: *mut T'], '()', '交换（unsafe）。'),
      item('NonNull')
    ]
  },
  'std::cmp': {
    doc: '比较 Trait 与工具。',
    items: [
      item('Ordering', 'enum'), item('Reverse', 'struct'), item('PartialEq', 'trait'), item('Eq', 'trait'), item('PartialOrd', 'trait'), item('Ord', 'trait'),
      fnItem('min', 'pub fn min<T: Ord>(v1: T, v2: T) -> T', ['v1: T', 'v2: T'], 'T', '较小值。'),
      fnItem('max', 'pub fn max<T: Ord>(v1: T, v2: T) -> T', ['v1: T', 'v2: T'], 'T', '较大值。'),
      fnItem('min_by', 'pub fn min_by<T, F>(v1: T, v2: T, compare: F) -> T', ['v1: T', 'v2: T', 'compare: F'], 'T', '自定义比较取小。'),
      fnItem('max_by', 'pub fn max_by<T, F>(v1: T, v2: T, compare: F) -> T', ['v1: T', 'v2: T', 'compare: F'], 'T', '自定义比较取大。'),
      fnItem('min_by_key', 'pub fn min_by_key<T, K, F>(v1: T, v2: T, f: F) -> T', ['v1: T', 'v2: T', 'f: F'], 'T', '按 key 取小。'),
      fnItem('max_by_key', 'pub fn max_by_key<T, K, F>(v1: T, v2: T, f: F) -> T', ['v1: T', 'v2: T', 'f: F'], 'T', '按 key 取大。')
    ]
  },
  'std::ops': {
    doc: '运算符重载 Trait 与范围类型。',
    items: [
      item('Range'), item('RangeInclusive'), item('RangeFrom'), item('RangeTo'), item('RangeToInclusive'), item('RangeFull'),
      item('Add', 'trait'), item('Sub', 'trait'), item('Mul', 'trait'), item('Div', 'trait'), item('Rem', 'trait'), item('Neg', 'trait'), item('Not', 'trait'),
      item('Deref', 'trait'), item('DerefMut', 'trait'), item('Index', 'trait'), item('IndexMut', 'trait'),
      item('Fn', 'trait'), item('FnMut', 'trait'), item('FnOnce', 'trait'), item('ControlFlow', 'enum')
    ]
  },
  'std::convert': {
    doc: '类型转换 Trait。',
    items: [item('From', 'trait'), item('Into', 'trait'), item('TryFrom', 'trait'), item('TryInto', 'trait'), item('AsRef', 'trait'), item('AsMut', 'trait'), item('Infallible', 'enum')]
  },
  'std::borrow': {
    doc: '借用与写时克隆。',
    items: [item('Borrow', 'trait'), item('BorrowMut', 'trait'), item('Cow'), item('ToOwned', 'trait')]
  },
  'std::hash': {
    doc: '哈希 Trait 与默认 hasher。',
    items: [item('Hash', 'trait'), item('Hasher', 'trait'), item('DefaultHasher'), item('BuildHasher', 'trait'), item('RandomState')]
  },
  'std::iter': {
    doc: '迭代器 Trait 与构造器。',
    items: [
      item('Iterator', 'trait'), item('IntoIterator', 'trait'), item('FromIterator', 'trait'), item('DoubleEndedIterator', 'trait'), item('ExactSizeIterator', 'trait'),
      fnItem('repeat', 'pub fn repeat<T: Clone>(elt: T) -> Repeat<T>', ['elt: T'], 'Repeat<T>', '无限重复元素。'),
      fnItem('once', 'pub fn once<T>(value: T) -> Once<T>', ['value: T'], 'Once<T>', '只产生一个元素的迭代器。'),
      fnItem('empty', 'pub fn empty<T>() -> Empty<T>', [], 'Empty<T>', '空迭代器。'),
      fnItem('successors', 'pub fn successors<T, F>(first: Option<T>, succ: F) -> Successors<T, F>', ['first: Option<T>', 'succ: F'], 'Successors<T, F>', '由前一项生成后一项。'),
      fnItem('from_fn', 'pub fn from_fn<T, F>(f: F) -> FromFn<F>', ['f: F'], 'FromFn<F>', '由闭包生成迭代器。')
    ]
  },
  'std::num': {
    doc: '数值类型与工具。',
    items: [item('NonZeroUsize'), item('NonZeroU32'), item('NonZeroU64'), item('NonZeroI32'), item('Wrapping'), item('Saturating'), item('ParseIntError'), item('ParseFloatError'), item('IntErrorKind', 'enum')]
  },
  'std::ffi': {
    doc: 'C/OS 字符串类型。',
    items: [item('CStr'), item('CString'), item('OsStr'), item('OsString'), item('NulError'), item('FromBytesWithNulError'), item('IntoStringError')]
  },
  'std::os': {
    doc: '平台相关扩展。',
    items: [modItem('unix'), modItem('windows')]
  },
  'std::os::unix': {
    doc: 'Unix 平台扩展。',
    items: [modItem('fs'), modItem('net'), modItem('process'), item('OsStrExt', 'trait'), item('OsStringExt', 'trait'), item('PermissionsExt', 'trait')]
  },
  'std::os::windows': {
    doc: 'Windows 平台扩展。',
    items: [modItem('fs'), modItem('process'), item('OsStrExt', 'trait'), item('OsStringExt', 'trait')]
  },
  'std::any': {
    doc: '动态类型检查。',
    items: [item('Any', 'trait'), item('TypeId'), fnItem('type_name', 'pub fn type_name<T: ?Sized>() -> &\'static str', [], '&\'static str', '获取类型名称（调试用）。'), fnItem('type_name_of_val', 'pub fn type_name_of_val<T: ?Sized>(val: &T) -> &\'static str', ['val: &T'], '&\'static str', '获取值的类型名称。')]
  },
  'std::error': {
    doc: '错误 Trait。',
    items: [item('Error', 'trait'), item('Result', 'type', '`Result<T, E>` 别名。')]
  },
  'std::panic': {
    doc: 'Panic 处理。',
    items: [
      fnItem('panic', 'pub fn panic(info: &PanicInfo) -> !', ['info: &PanicInfo'], '!', '触发 panic（通常用 `panic!` 宏）。'),
      fnItem('catch_unwind', 'pub fn catch_unwind<F: FnOnce() -> R + UnwindSafe, R>(f: F) -> Result<R>', ['f: F'], 'Result<R>', '捕获 panic。'),
      fnItem('resume_unwind', 'pub fn resume_unwind(payload: Box<dyn Any + Send>) -> !', ['payload: Box<dyn Any + Send>'], '!', '继续展开。'),
      fnItem('set_hook', 'pub fn set_hook(hook: Box<dyn Fn(&PanicHookInfo) + Sync + Send>)', ['hook: Box<dyn Fn(&PanicHookInfo) + Sync + Send>'], '()', '设置 panic hook。'),
      fnItem('take_hook', 'pub fn take_hook() -> Box<dyn Fn(&PanicHookInfo) + Sync + Send>', [], 'Box<dyn Fn(&PanicHookInfo) + Sync + Send>', '取走当前 hook。'),
      item('PanicInfo'), item('PanicHookInfo'), item('AssertUnwindSafe')
    ]
  },
  'std::hint': {
    doc: '编译器提示。',
    items: [
      fnItem('black_box', 'pub fn black_box<T>(dummy: T) -> T', ['dummy: T'], 'T', '阻止编译器优化该值。'),
      fnItem('spin_loop', 'pub fn spin_loop()', [], '()', '自旋等待提示。'),
      fnItem('unreachable_unchecked', 'pub const unsafe fn unreachable_unchecked() -> !', [], '!', '声明不可达（unsafe）。')
    ]
  },
  'std::future': {
    doc: '异步 Future Trait。',
    items: [item('Future', 'trait'), item('IntoFuture', 'trait'), fnItem('pending', 'pub fn pending<T>() -> Pending<T>', [], 'Pending<T>', '永远 pending 的 future。'), fnItem('ready', 'pub fn ready<T>(t: T) -> Ready<T>', ['t: T'], 'Ready<T>', '立即就绪的 future。')]
  },
  'std::task': {
    doc: '异步任务上下文。',
    items: [item('Poll', 'enum'), item('Context'), item('Waker'), item('RawWaker'), item('RawWakerVTable'), fnItem('ready', 'pub fn ready<T>(t: T) -> Ready<T>', ['t: T'], 'Ready<T>', '立即就绪。')]
  },
  'std::marker': {
    doc: '标记 Trait。',
    items: [item('PhantomData'), item('Send', 'trait'), item('Sync', 'trait'), item('Copy', 'trait'), item('Sized', 'trait'), item('Unpin', 'trait')]
  },
  'std::rc': {
    doc: '单线程引用计数。',
    items: [item('Rc'), item('Weak')]
  },
  'std::cell': {
    doc: '内部可变性。',
    items: [item('Cell'), item('RefCell'), item('Ref'), item('RefMut'), item('OnceCell'), item('UnsafeCell'), item('BorrowError'), item('BorrowMutError')]
  },
  'std::string': {
    doc: '字符串类型。',
    items: [item('String'), item('ToString', 'trait'), item('FromUtf8Error'), item('FromUtf16Error'), item('Drain')]
  },
  'std::vec': {
    doc: '动态数组。',
    items: [item('Vec'), item('IntoIter'), item('Drain'), item('Splice'), item('Windows'), item('Chunks')]
  },
  'std::option': {
    doc: '可选值。',
    items: [item('Option', 'enum'), item('IntoIter')]
  },
  'std::result': {
    doc: '结果类型。',
    items: [item('Result', 'enum'), item('IntoIter')]
  },
  'std::boxed': {
    doc: '堆分配。',
    items: [item('Box')]
  },
  'std::slice': {
    doc: '切片。',
    items: [item('Iter'), item('IterMut'), item('Windows'), item('Chunks'), item('ChunksMut'), item('Split'), item('RSplit')]
  },
  'std::str': {
    doc: '字符串切片工具。',
    items: [item('Chars'), item('CharIndices'), item('Bytes'), item('Lines'), item('Split'), item('SplitWhitespace'), item('MatchIndices'), item('Matches'), item('Utf8Error'), item('ParseBoolError'), item('FromStr', 'trait')]
  },
  'std::array': {
    doc: '定长数组。',
    items: [item('IntoIter'), item('TryFromSliceError')]
  },
  'std::primitive': {
    doc: '原始类型模块（`std::primitive::i32` 等）。',
    items: ['bool', 'char', 'str', 'u8', 'u16', 'u32', 'u64', 'u128', 'usize', 'i8', 'i16', 'i32', 'i64', 'i128', 'isize', 'f32', 'f64'].map((n) => item(n, 'primitive'))
  },
  'std::prelude': {
    doc: '预导入模块。',
    items: [item('v1', 'module'), item('rust_2018', 'module'), item('rust_2021', 'module')]
  },
  'std::prelude::v1': {
    doc: '默认预导入项（无需 use 即可使用）。',
    items: ['Vec', 'String', 'Option', 'Result', 'Box', 'Some', 'None', 'Ok', 'Err', 'Clone', 'Copy', 'Default', 'Drop', 'PartialEq', 'Eq', 'PartialOrd', 'Ord', 'AsRef', 'AsMut', 'Into', 'From', 'Iterator', 'Extend', 'IntoIterator', 'ToString', 'ToOwned'].map((n) => item(n))
  },
  'std::thread::Builder': { doc: '线程构造器。', items: [] },
  'std::sync::OnceLock': { doc: '线程安全的一次性初始化容器。', items: [] }
};

module.exports.STD_MODULES = STD_MODULES;

/** Find std/prelude docs for an item, for hover. */
function findStdItem(name) {
  const t = getType(name);
  if (t) return { name, kind: t.kind, doc: t.doc, signature: t.kind === 'primitive' ? name : `${t.kind} ${name}` };
  return null;
}

module.exports.findStdItem = findStdItem;
