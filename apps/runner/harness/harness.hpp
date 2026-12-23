// Compiled in front of the candidate's C++ code, or next to a C object file. It reads one JSON job from stdin,
// converts the arguments to the types that solution() asks for, calls it, and prints the job's marker and the result.
#pragma once
#include <bits/stdc++.h>
#include <sys/resource.h>
#include <unistd.h>

namespace examforge {

struct Error : std::runtime_error {
  using std::runtime_error::runtime_error;
};

struct Json {
  enum Kind { Null, Bool, Number, String, Array, Object } kind = Null;
  std::string text;  // The decoded text of a string, the JSON text of everything else
  std::vector<Json> items;
};

class Parser {
 public:
  explicit Parser(const std::string& source) : s(source) {}

  // The input is written by the runner, so it is always valid JSON.
  Json value() {
    skip();
    Json json;
    const size_t start = at;
    if (s[at] == '"') {
      json.kind = Json::String;
      json.text = string();
      return json;
    }
    if (s[at] == '[') {
      json.kind = Json::Array;
      list(']', [&] { json.items.push_back(value()); });
    } else if (s[at] == '{') {
      json.kind = Json::Object;
      list('}', [&] {
        skip();
        Json key;
        key.kind = Json::String;
        key.text = string();
        skip();
        ++at;  // The colon
        json.items.push_back(std::move(key));
        json.items.push_back(value());
      });
    } else {
      while (at < s.size() && !std::strchr(",]} \n\r\t", s[at])) ++at;
      json.kind = s[start] == 'n' ? Json::Null : s[start] == 't' || s[start] == 'f' ? Json::Bool : Json::Number;
    }
    json.text = s.substr(start, at - start);
    return json;
  }

 private:
  const std::string& s;
  size_t at = 0;

  void skip() {
    while (at < s.size() && std::isspace(static_cast<unsigned char>(s[at]))) ++at;
  }
  template <class F>
  void list(char end, F item) {
    ++at;
    for (skip(); s.at(at) != end; skip()) {
      if (s[at] == ',') ++at;
      item();
    }
    ++at;
  }
  unsigned hex() {
    const unsigned code = std::stoul(s.substr(at, 4), nullptr, 16);
    at += 4;
    return code;
  }
  std::string string() {
    std::string out;
    for (++at; s.at(at) != '"';) {
      char c = s[at++];
      if (c != '\\') {
        out += c;
        continue;
      }
      c = s[at++];
      if (c != 'u') {
        static const char from[] = "nrtbf", to[] = "\n\r\t\b\f";
        const char* found = std::strchr(from, c);
        out += found ? to[found - from] : c;
        continue;
      }
      unsigned code = hex();
      if (code >= 0xD800 && code < 0xDC00 && s.compare(at, 2, "\\u") == 0) {
        at += 2;
        code = 0x10000 + ((code - 0xD800) << 10) + (hex() - 0xDC00);
      }
      if (code < 0x80) {
        out += static_cast<char>(code);
      } else if (code < 0x800) {
        out += {static_cast<char>(0xC0 | code >> 6), static_cast<char>(0x80 | (code & 63))};
      } else if (code < 0x10000) {
        out += {static_cast<char>(0xE0 | code >> 12), static_cast<char>(0x80 | (code >> 6 & 63)), static_cast<char>(0x80 | (code & 63))};
      } else {
        out += {static_cast<char>(0xF0 | code >> 18), static_cast<char>(0x80 | (code >> 12 & 63)),
                static_cast<char>(0x80 | (code >> 6 & 63)), static_cast<char>(0x80 | (code & 63))};
      }
    }
    ++at;
    return out;
  }
};

template <class>
inline constexpr bool unsupported = false;
template <class T>
concept Pair = requires(T t) { t.first; t.second; };
template <class T>
concept Range = requires(T t) { t.begin(); t.end(); typename T::value_type; };
template <class T>
concept Growing = Range<T> && requires(T t, typename T::value_type v) { t.insert(t.end(), v); };

[[noreturn]] inline void mismatch(const Json& json, const char* wanted) {
  throw Error("The input " + json.text.substr(0, 60) + " does not fit the parameter type " + wanted);
}

// ---------------- JSON to C++ ----------------
template <class T>
T from(const Json& json) {
  if constexpr (std::is_same_v<T, bool>) {
    if (json.kind != Json::Bool) mismatch(json, "bool");
    return json.text == "true";
  } else if constexpr (std::is_same_v<T, char>) {
    if (json.kind != Json::String || json.text.size() != 1) mismatch(json, "char");
    return json.text[0];
  } else if constexpr (std::is_integral_v<T>) {
    long long number = 0;
    const char* end = json.text.data() + json.text.size();
    const auto [stop, error] = std::from_chars(json.text.data(), end, number);
    if (json.kind != Json::Number || error != std::errc() || stop != end || !std::in_range<std::common_type_t<T, short>>(number)) {
      mismatch(json, sizeof(T) < 8 ? "int" : "long long");
    }
    return static_cast<T>(number);
  } else if constexpr (std::is_floating_point_v<T>) {
    if (json.kind != Json::Number) mismatch(json, "double");
    return static_cast<T>(std::stod(json.text));
  } else if constexpr (std::is_same_v<T, std::string>) {
    return json.text;
  } else if constexpr (Pair<T>) {
    if (json.items.size() != 2) mismatch(json, "pair");
    return T{from<std::remove_const_t<decltype(T::first)>>(json.items[0]), from<decltype(T::second)>(json.items[1])};
  } else if constexpr (Growing<T>) {
    if (json.kind != Json::Array) mismatch(json, "vector");
    T out;
    for (const Json& item : json.items) out.insert(out.end(), from<typename T::value_type>(item));
    return out;
  } else {
    static_assert(unsupported<T>, "solution() has a parameter type that is not supported. Use the types of the starter code.");
  }
}

// ---------------- C++ to JSON ----------------
inline void write(std::string& out, const std::string& text) {
  out += '"';
  for (const char c : text) {
    if (c == '"' || c == '\\') {
      out += '\\';
      out += c;
    } else if (static_cast<unsigned char>(c) < 0x20) {
      char code[8];
      std::snprintf(code, sizeof code, "\\u%04x", c);
      out += code;
    } else {
      out += c;
    }
  }
  out += '"';
}

template <class T>
void write(std::string& out, const T& value) {
  if constexpr (std::is_same_v<T, bool>) {
    out += value ? "true" : "false";
  } else if constexpr (std::is_same_v<T, char>) {
    write(out, std::string(1, value));
  } else if constexpr (std::is_integral_v<T>) {
    out += std::to_string(value);
  } else if constexpr (std::is_floating_point_v<T>) {
    if (!std::isfinite(value)) {
      out += "null";
      return;
    }
    char digits[64];
    out.append(digits, std::to_chars(digits, digits + sizeof digits, static_cast<double>(value)).ptr);
  } else if constexpr (Pair<T>) {
    out += '[';
    write(out, value.first);
    out += ',';
    write(out, value.second);
    out += ']';
  } else if constexpr (Range<T>) {
    out += '[';
    bool first = true;
    for (const auto& item : value) {
      if (!first) out += ',';
      first = false;
      write(out, static_cast<const typename T::value_type&>(item));
    }
    out += ']';
  } else {
    static_assert(unsupported<T>, "solution() has a return type that is not supported. Use the types of the starter code.");
  }
}

// ---------------- Calling solution() ----------------
/** const char** and char** are filled in the same way. */
template <class T>
struct Bare {
  using type = std::remove_const_t<T>;
};
template <class T>
  requires std::is_pointer_v<T>
struct Bare<T> {
  using type = typename Bare<std::remove_pointer_t<T>>::type*;
};

// Pointers follow the usual C convention for coding tests. An array is followed by its size, and an array of arrays
// also by the size of each row. When no input is left, int* and int** receive the sizes of the returned array.
class Arguments {
 public:
  explicit Arguments(const std::vector<Json>& json) : inputs(json) {}
  int returnSize = 0;
  int* returnColumnSizes = nullptr;

  template <class T>
  T next() {
    if constexpr (std::is_pointer_v<T>) {
      return (T)pointer<std::remove_pointer_t<typename Bare<T>::type>>();
    } else {
      if constexpr (std::is_integral_v<T> && !std::is_same_v<T, bool> && !std::is_same_v<T, char>) {
        if (size >= 0) return static_cast<T>(std::exchange(size, -1));
      }
      return from<T>(input());
    }
  }
  void finish() const {
    if (used != inputs.size()) wrongCount();
  }

 private:
  const std::vector<Json>& inputs;
  size_t used = 0;
  long long size = -1;
  int* columnSizes = nullptr;

  [[noreturn]] void wrongCount() const {
    throw Error("The parameters of solution() do not fit the " + std::to_string(inputs.size()) + " input value(s) of this test");
  }
  const Json& input() {
    if (used == inputs.size()) wrongCount();
    return inputs[used++];
  }
  template <class T>
  static T* allocate(size_t count) {
    T* memory = static_cast<T*>(std::calloc(std::max<size_t>(count, 1), sizeof(T)));
    if (!memory) throw std::bad_alloc();
    return memory;
  }
  static char* text(const Json& json) {
    char* copy = allocate<char>(json.text.size() + 1);
    std::memcpy(copy, json.text.data(), json.text.size());
    return copy;
  }
  template <class T>
  static T* array(const Json& json) {
    if (json.kind != Json::Array) mismatch(json, "array");
    T* out = allocate<T>(json.items.size());
    for (size_t i = 0; i < json.items.size(); ++i) {
      if constexpr (std::is_same_v<T, char*>) out[i] = text(json.items[i]);
      else out[i] = from<T>(json.items[i]);
    }
    return out;
  }
  template <class T>
  T* pointer() {
    if constexpr (std::is_same_v<T, int>) {
      if (columnSizes) return std::exchange(columnSizes, nullptr);
      if (used == inputs.size()) return &returnSize;
    }
    if constexpr (std::is_same_v<T, int*>) {
      if (used == inputs.size()) return &returnColumnSizes;
    }
    if constexpr (std::is_same_v<T, char>) {
      return text(input());
    } else if constexpr (std::is_same_v<T, char*> || !std::is_pointer_v<T>) {
      const Json& json = input();
      size = json.items.size();
      return array<T>(json);
    } else {
      using Item = std::remove_pointer_t<T>;
      static_assert(!std::is_pointer_v<Item> || std::is_same_v<Item, char*>, "solution() has a parameter type that is not supported. Use the types of the starter code.");
      const Json& json = input();
      if (json.kind != Json::Array) mismatch(json, "array");
      size = json.items.size();
      T* rows = allocate<T>(json.items.size());
      columnSizes = allocate<int>(json.items.size());
      for (size_t i = 0; i < json.items.size(); ++i) {
        rows[i] = array<Item>(json.items[i]);
        columnSizes[i] = static_cast<int>(json.items[i].items.size());
      }
      return rows;
    }
  }
};

template <class T>
void writeArray(std::string& out, T* items, int size, const int* columnSizes) {
  if (size < 0 || size > 10'000'000) throw Error("*returnSize is not a valid size");
  if (!items && size > 0) throw Error("solution() returned NULL, but *returnSize is not 0");
  out += '[';
  for (int i = 0; i < size; ++i) {
    if (i) out += ',';
    if constexpr (std::is_same_v<T, char*>) {
      write(out, std::string(items[i] ? items[i] : ""));
    } else if constexpr (std::is_pointer_v<T>) {
      if (!columnSizes) throw Error("*returnColumnSizes was not set");
      writeArray(out, items[i], columnSizes[i], nullptr);
    } else {
      write(out, items[i]);
    }
  }
  out += ']';
}

template <class R>
void writeResult(std::string& out, const R& result, const Arguments& arguments) {
  if constexpr (std::is_pointer_v<R>) {
    using T = std::remove_pointer_t<typename Bare<R>::type>;
    if constexpr (std::is_same_v<T, char>) {
      if (result) write(out, std::string(result));
      else out += "null";
    } else {
      writeArray(out, (T*)result, arguments.returnSize, arguments.returnColumnSizes);
    }
  } else {
    write(out, result);
  }
}

template <class R, class... P, size_t... I>
std::string call(R (*solution)(P...), const std::vector<Json>& inputs, std::index_sequence<I...>) {
  Arguments arguments(inputs);
  // Braces make the parameters convert from left to right.
  std::tuple<std::remove_cvref_t<P>...> values{arguments.next<std::remove_cvref_t<P>>()...};
  arguments.finish();
  std::string out = "{\"result\":";
  const auto started = std::chrono::steady_clock::now();
  std::chrono::duration<double, std::milli> ms;
  if constexpr (std::is_void_v<R>) {
    solution(static_cast<P&&>(std::get<I>(values))...);
    ms = std::chrono::steady_clock::now() - started;
    out += "null";
  } else {
    const std::remove_cvref_t<R> result = solution(static_cast<P&&>(std::get<I>(values))...);
    ms = std::chrono::steady_clock::now() - started;
    writeResult(out, result, arguments);
  }
  rusage usage{};
  getrusage(RUSAGE_SELF, &usage);
  return out + ",\"ms\":" + std::to_string(ms.count()) + ",\"memoryKb\":" + std::to_string(usage.ru_maxrss) + "}";
}

template <class R, class... P>
int run(R (*solution)(P...)) {
  try {
    const std::string source{std::istreambuf_iterator<char>(std::cin), {}};
    const Json job = Parser(source).value();  // {"marker": ..., "args": [...]}
    const std::string report = call(solution, job.items[3].items, std::index_sequence_for<P...>{});
    std::cout.flush();
    std::fflush(nullptr);
    const std::string line = "\n" + job.items[1].text + report + "\n";
    for (size_t sent = 0; sent < line.size();) {
      const ssize_t count = ::write(1, line.data() + sent, line.size() - sent);
      if (count <= 0) _exit(1);
      sent += count;
    }
    _exit(0);
  } catch (const std::bad_alloc&) {
    _exit(137);
  } catch (const std::exception& error) {
    std::cerr << error.what() << std::endl;
  } catch (...) {
    std::cerr << "solution() threw a value that is not an exception" << std::endl;
  }
  _exit(1);
}

}  // namespace examforge
