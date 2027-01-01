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

  protected override void WndProc(ref Message m) {
    if (m.Msg != 0x14) { base.WndProc(ref m); return; } // WM_ERASEBKGND
    using (var g = Graphics.FromHdc(m.WParam)) g.Clear(Color.Purple);
    m.Result = (IntPtr)1;
  }

  static void Main(string[] args) {
    IntPtr desktop = FindWindow("Progman", null), done;
    SendMessageTimeout(desktop, 0x052C, (IntPtr)0xD, (IntPtr)1, 2, 1000, out done); // makes the layer behind the icons
    IntPtr icons = FindWindowEx(desktop, IntPtr.Zero, "SHELLDLL_DefView", null);
    var b = Screen.PrimaryScreen.Bounds;
    var live = new Live();
    live.CreateHandle(new CreateParams { Caption = "Live wallpaper", Style = unchecked((int)0x80000000), Width = b.Width, Height = b.Height });
    IntPtr h = live.Handle;
    SetWindowLongPtr(h, -16, (IntPtr)0x46000000);  // a child that clips
    SetWindowLongPtr(h, -20, (IntPtr)0x08080020);  // layered, click-through, never active
    bool layered = SetLayeredWindowAttributes(h, 0, 255, 2);
    SetParent(h, desktop);
    SetWindowPos(h, icons, 0, 0, b.Width, b.Height, 0x70);
    File.WriteAllText(args[0], string.Format("icons {0}, on the desktop: {1}, layered: {2}, visible: {3}, extended style {4:X}",
      icons, icons != IntPtr.Zero && GetParent(h) == desktop, layered, IsWindowVisible(h), GetWindowLongPtr(h, -20).ToInt64()));
    Application.Run();
  }
}
