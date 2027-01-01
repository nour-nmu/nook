// Stands in for another program's live wallpaper: a purple layer behind the desktop icons, placed the way such
// programs do it. Writes down where it ended up.
using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;

class Live : NativeWindow {
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string c, string t);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string t);
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint ms, out IntPtr r);
  [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowLongPtr(IntPtr h, int i, IntPtr v);
  [DllImport("user32.dll")] static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
  [DllImport("user32.dll")] static extern bool SetLayeredWindowAttributes(IntPtr h, uint c, byte a, uint f);
  [DllImport("user32.dll")] static extern IntPtr SetParent(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int t, uint f);

  static int erased, painted;
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0xF) File.WriteAllText("paint.txt", "paints " + ++painted + " erases " + erased); if (m.Msg == 0x14) erased++;
    if (m.Msg != 0x14) { base.WndProc(ref m); return; } // WM_ERASEBKGND
    using (var g = Graphics.FromHdc(m.WParam)) g.Clear(Color.Purple);
    m.Result = (IntPtr)1;
  }

  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint w);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, System.Text.StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool RedrawWindow(IntPtr h, IntPtr r, IntPtr g, uint f);
  static string Stack(IntPtr parent, string pad) {
    var all = "";
    for (IntPtr c = GetWindow(parent, 5); c != IntPtr.Zero; c = GetWindow(c, 2)) {
      var n = new System.Text.StringBuilder(99); GetClassName(c, n, 99);
      all += string.Format("\nSTACK {0}{1} {2} style {3:X} ex {4:X} visible {5}", pad, c, n, GetWindowLongPtr(c, -16).ToInt64(), GetWindowLongPtr(c, -20).ToInt64(), IsWindowVisible(c));
      if (pad == "") all += Stack(c, "  ");
    }
    return all;
  }
  [StructLayout(LayoutKind.Sequential)] struct P { public int x, y; }
  [StructLayout(LayoutKind.Sequential)] struct R4 { public int l, t, r, b; }
  [StructLayout(LayoutKind.Sequential, Pack = 1)] struct Blend { public byte op, flags, alpha, format; }
  [DllImport("user32.dll", SetLastError = true)] static extern bool UpdateLayeredWindow(IntPtr h, IntPtr to, IntPtr at, ref P size, IntPtr from, ref P src, uint key, ref Blend b, uint f);
  [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h);
  [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr d);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R4 r);
  [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr d);
  [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr d, IntPtr o);
  [DllImport("gdi32.dll")] static extern uint GetPixel(IntPtr d, int x, int y);
  static string Ulw(IntPtr h, Rectangle b) {
    var pic = new Bitmap(b.Width, b.Height, System.Drawing.Imaging.PixelFormat.Format32bppPArgb); using (var g = Graphics.FromImage(pic)) g.Clear(Color.Purple);
    IntPtr dc = CreateCompatibleDC(IntPtr.Zero); SelectObject(dc, pic.GetHbitmap(Color.FromArgb(0)));
    var size = new P { x = b.Width, y = b.Height }; var zero = new P(); var blend = new Blend { alpha = 255, format = 1 };
    bool ok = UpdateLayeredWindow(h, IntPtr.Zero, IntPtr.Zero, ref size, dc, ref zero, 0, ref blend, 2); return ok + " " + Marshal.GetLastWin32Error();
  }
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  static void Main(string[] args) {
    string how = args[1];
    IntPtr desktop = FindWindow("Progman", null), done;
    if (how != "nomessage") SendMessageTimeout(desktop, 0x052C, (IntPtr)0xD, (IntPtr)1, 2, 1000, out done); // makes the layer behind the icons
    IntPtr icons = FindWindowEx(desktop, IntPtr.Zero, "SHELLDLL_DefView", null);
    var b = Screen.PrimaryScreen.Bounds;
    var live = new Live();
    live.CreateHandle(new CreateParams { Caption = "Live wallpaper", Style = unchecked((int)0x80000000), Width = b.Width, Height = b.Height });
    IntPtr h = live.Handle;
    SetWindowLongPtr(h, -16, (IntPtr)(how == "noclip" ? 0x40000000 : 0x46000000));  // a child that clips
    SetWindowLongPtr(h, -20, (IntPtr)0x08080020);  // layered, click-through, never active
    bool layered = how != "ulw" && SetLayeredWindowAttributes(h, 0, 255, 2);
    IntPtr worker = FindWindowEx(desktop, IntPtr.Zero, "WorkerW", null);
    SetParent(h, how == "worker" ? worker : desktop);
    if (how == "after") { SetWindowLongPtr(h, -20, (IntPtr)0x08080020); layered = SetLayeredWindowAttributes(h, 0, 255, 2); }
    if (how == "plain") SetWindowLongPtr(h, -20, (IntPtr)0x08000020);
    SetWindowPos(h, how == "worker" ? IntPtr.Zero : icons, 0, 0, b.Width, b.Height, 0x70);
    string note = how == "ulw" ? Ulw(h, b) : "";
    if (how == "timer" || how == "noclip") { var t = new Timer { Interval = 100 }; t.Tick += delegate { IntPtr d = GetDC(h); using (var g = Graphics.FromHdc(d)) g.Clear(Color.Purple); File.WriteAllText("paint.txt", "paints own pixel " + GetPixel(d, 300, 100).ToString("X")); ReleaseDC(h, d); }; t.Start(); }
    if (how == "hideicons") ShowWindow(icons, 0);
    if (how == "top") SetWindowPos(h, IntPtr.Zero, 0, 0, 0, 0, 0x13);
    if (how == "redrawall") RedrawWindow(desktop, IntPtr.Zero, IntPtr.Zero, 0x185);
    if (how == "workerlast") { SetWindowPos(worker, (IntPtr)1, 0, 0, 0, 0, 0x13); RedrawWindow(worker, IntPtr.Zero, IntPtr.Zero, 0x185); }
    if (how == "hideworker") ShowWindow(worker, 0);
    if (how == "showagain") ShowWindow(icons, 5);
    note += " progman ex " + GetWindowLongPtr(desktop, -20).ToInt64().ToString("X") + " style " + GetWindowLongPtr(desktop, -16).ToInt64().ToString("X");
    R4 at; GetWindowRect(h, out at); note += " rect " + at.l + "," + at.t + "," + at.r + "," + at.b + " screen " + b;
    if (how == "redraw") RedrawWindow(h, IntPtr.Zero, IntPtr.Zero, 0x105);
    File.WriteAllText(args[0], string.Format("icons {0}, on the desktop: {1}, layered: {2}, visible: {3}, extended style {4:X}",
      icons, icons != IntPtr.Zero && GetParent(h) == desktop, layered, IsWindowVisible(h), GetWindowLongPtr(h, -20).ToInt64()) + "\nSTACK note " + note + Stack(desktop, ""));
    Application.Run();
  }
}
