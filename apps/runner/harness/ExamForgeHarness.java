import java.io.PrintStream;
import java.lang.reflect.Array;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.Type;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Reads one JSON job from stdin, converts the arguments to the types that Solution.solution() asks for, calls it, and
 * prints the job's marker and the result.
 */
final class ExamForgeHarness {
  /** A number as it was written, so that nothing is lost before its type is known. */
  private record Num(String text) {}

  private static final class Problem extends RuntimeException {
    Problem(String message) {
      super(message);
    }
  }

  public static void main(String[] args) throws Exception {
    PrintStream out = System.out;
    int code = 1;
    try {
      String source = new String(System.in.readAllBytes(), StandardCharsets.UTF_8);
      Map<?, ?> job = (Map<?, ?>) new Parser(source).value();
      String report = run((List<?>) job.get("args"));
      System.out.flush();
      out.write(("\n" + job.get("marker") + report + "\n").getBytes(StandardCharsets.UTF_8));
      out.flush();
      code = 0;
    } catch (OutOfMemoryError e) {
      code = 137;
    } catch (Problem e) {
      System.err.println(e.getMessage());
    } catch (Throwable e) {
      System.err.println(describe(e));
    }
    System.err.flush();
    // Also ends threads that the candidate left running.
    Runtime.getRuntime().halt(code);
  }

  private static String describe(Throwable error) {
    StringBuilder text = new StringBuilder(error.toString());
    for (StackTraceElement frame : error.getStackTrace()) {
      if ("Solution.java".equals(frame.getFileName())) {
        return text.append(" (Solution.java:").append(frame.getLineNumber()).append(')').toString();
      }
    }
    return text.toString();
  }

  private static String run(List<?> inputs) throws Throwable {
    Method solution = find(inputs.size());
    Type[] types = solution.getGenericParameterTypes();
    Object[] values = new Object[types.length];
    for (int i = 0; i < types.length; i++) values[i] = convert(inputs.get(i), types[i]);
    Object target = null;
    if (!Modifier.isStatic(solution.getModifiers())) {
      var constructor = solution.getDeclaringClass().getDeclaredConstructor();
      constructor.setAccessible(true);
      target = construct(constructor);
    }
    long started = System.nanoTime();
    Object result;
    try {
      result = solution.invoke(target, values);
    } catch (InvocationTargetException e) {
      throw e.getCause();
    }
    double ms = (System.nanoTime() - started) / 1e6;
    Runtime runtime = Runtime.getRuntime();
    long memoryKb = (runtime.totalMemory() - runtime.freeMemory()) / 1024;
    StringBuilder out = new StringBuilder("{\"result\":");
    write(out, result);
    return out.append(",\"ms\":").append(ms).append(",\"memoryKb\":").append(memoryKb).append('}').toString();
  }

  private static Object construct(java.lang.reflect.Constructor<?> constructor) throws Throwable {
    try {
      return constructor.newInstance();
    } catch (InvocationTargetException e) {
      throw e.getCause();
    }
  }

  private static Method find(int inputs) {
    Class<?> type;
    try {
      type = Class.forName("Solution");
    } catch (ClassNotFoundException e) {
      throw new Problem("No class named \"Solution\" was found");
    }
    Method found = null;
    for (Method method : type.getDeclaredMethods()) {
      if (!method.getName().equals("solution") || method.isSynthetic()) continue;
      if (found == null || method.getParameterCount() == inputs) found = method;
    }
    if (found == null) throw new Problem("No method named \"solution\" was found in the class Solution");
    if (found.getParameterCount() != inputs) {
      throw new Problem("solution() has " + found.getParameterCount() + " parameter(s), but this test has " + inputs + " input value(s)");
    }
    found.setAccessible(true);
    return found;
  }

  private static Object convert(Object value, Type type) {
    if (type instanceof ParameterizedType generic) {
      Class<?> raw = (Class<?>) generic.getRawType();
      if (raw.isAssignableFrom(ArrayList.class) && value instanceof List<?> list) {
        List<Object> out = new ArrayList<>(list.size());
        for (Object item : list) out.add(convert(item, generic.getActualTypeArguments()[0]));
        return out;
      }
      throw mismatch(value, type);
    }
    if (type == Object.class || !(type instanceof Class<?> wanted)) return natural(value);
    if (wanted == String.class) return value == null ? null : text(value);
    if (wanted.isArray() && value instanceof List<?> list) {
      Object out = Array.newInstance(wanted.getComponentType(), list.size());
      for (int i = 0; i < list.size(); i++) Array.set(out, i, convert(list.get(i), wanted.getComponentType()));
      return out;
    }
    if (wanted.isAssignableFrom(ArrayList.class) && value instanceof List<?>) return natural(value);
    if ((wanted == boolean.class || wanted == Boolean.class) && value instanceof Boolean) return value;
    if ((wanted == char.class || wanted == Character.class) && value instanceof String s && s.length() == 1) return s.charAt(0);
    if (value instanceof Num(String number)) {
      try {
        if (wanted == int.class || wanted == Integer.class) return Integer.valueOf(number);
        if (wanted == long.class || wanted == Long.class) return Long.valueOf(number);
        if (wanted == double.class || wanted == Double.class) return Double.valueOf(number);
        if (wanted == float.class || wanted == Float.class) return Float.valueOf(number);
        if (wanted == short.class || wanted == Short.class) return Short.valueOf(number);
        if (wanted == byte.class || wanted == Byte.class) return Byte.valueOf(number);
      } catch (NumberFormatException e) {
        throw mismatch(value, type);
      }
    }
    throw mismatch(value, type);
  }

  private static Problem mismatch(Object value, Type type) {
    String shown = text(value);
    if (shown.length() > 60) shown = shown.substring(0, 60);
    String name = type instanceof Class<?> c ? c.getSimpleName() : type.getTypeName();
    return new Problem("The input " + shown + " does not fit the parameter type " + name);
  }

  /** For a parameter of type Object. */
  private static Object natural(Object value) {
    if (value instanceof Num(String number)) {
      try {
        return Integer.valueOf(number);
      } catch (NumberFormatException e) {
        try {
          return Long.valueOf(number);
        } catch (NumberFormatException e2) {
          return Double.valueOf(number);
        }
      }
    }
    if (value instanceof List<?> list) {
      List<Object> out = new ArrayList<>(list.size());
      for (Object item : list) out.add(natural(item));
      return out;
    }
    if (value instanceof Map<?, ?> map) {
      Map<Object, Object> out = new LinkedHashMap<>();
      map.forEach((key, item) -> out.put(key, natural(item)));
      return out;
    }
    return value;
  }

  /** Text stays as it is. Everything else becomes its JSON text. */
  private static String text(Object value) {
    if (value instanceof String s) return s;
    StringBuilder out = new StringBuilder();
    write(out, value);
    return out.toString();
  }

  private static void write(StringBuilder out, Object value) {
    if (value == null) {
      out.append("null");
    } else if (value instanceof Num(String number)) {
      out.append(number);
    } else if (value instanceof Double || value instanceof Float) {
      double number = ((Number) value).doubleValue();
      out.append(Double.isFinite(number) ? value.toString() : "null");
    } else if (value instanceof Boolean || value instanceof Number) {
      out.append(value);
    } else if (value instanceof Map<?, ?> map) {
      out.append('{');
      String comma = "";
      for (Map.Entry<?, ?> entry : map.entrySet()) {
        out.append(comma);
        quote(out, String.valueOf(entry.getKey()));
        out.append(':');
        write(out, entry.getValue());
        comma = ",";
      }
      out.append('}');
    } else if (value instanceof Collection<?> items) {
      out.append('[');
      String comma = "";
      for (Object item : items) {
        out.append(comma);
        write(out, item);
        comma = ",";
      }
      out.append(']');
    } else if (value.getClass().isArray()) {
      out.append('[');
      for (int i = 0; i < Array.getLength(value); i++) {
        if (i > 0) out.append(',');
        write(out, Array.get(value, i));
      }
      out.append(']');
    } else {
      quote(out, value.toString());
    }
  }

  private static void quote(StringBuilder out, String text) {
    out.append('"');
    for (int i = 0; i < text.length(); i++) {
      char c = text.charAt(i);
      if (c == '"' || c == '\\') out.append('\\').append(c);
      else if (c < 0x20) out.append(String.format("\\u%04x", (int) c));
      else out.append(c);
    }
    out.append('"');
  }

  /** The input is written by the runner, so it is always valid JSON. */
  private static final class Parser {
    private final String s;
    private int at = 0;

    Parser(String source) {
      s = source;
    }

    Object value() {
      skip();
      char c = s.charAt(at);
      if (c == '"') return string();
      if (c == '[') {
        List<Object> items = new ArrayList<>();
        at++;
        for (skip(); s.charAt(at) != ']'; skip()) {
          if (s.charAt(at) == ',') at++;
          items.add(value());
        }
        at++;
        return items;
      }
      if (c == '{') {
        Map<String, Object> entries = new LinkedHashMap<>();
        at++;
        for (skip(); s.charAt(at) != '}'; skip()) {
          if (s.charAt(at) == ',') at++;
          skip();
          String key = string();
          skip();
          at++; // The colon
          entries.put(key, value());
        }
        at++;
        return entries;
      }
      int start = at;
      while (at < s.length() && ",]} \n\r\t".indexOf(s.charAt(at)) < 0) at++;
      return switch (c) {
        case 'n' -> null;
        case 't' -> true;
        case 'f' -> false;
        default -> new Num(s.substring(start, at));
      };
    }

    private void skip() {
      while (at < s.length() && Character.isWhitespace(s.charAt(at))) at++;
    }

    private String string() {
      StringBuilder out = new StringBuilder();
      for (at++; s.charAt(at) != '"'; ) {
        char c = s.charAt(at++);
        if (c == '\\') {
          c = s.charAt(at++);
          if (c == 'u') {
            c = (char) Integer.parseInt(s.substring(at, at + 4), 16);
            at += 4;
          } else {
            int known = "nrtbf".indexOf(c);
            if (known >= 0) c = "\n\r\t\b\f".charAt(known);
          }
        }
        out.append(c);
      }
      at++;
      return out.toString();
    }
  }
}
