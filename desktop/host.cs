// The desktop program: a window of its own, the local service behind it, and nothing to install.
// build.mjs compiles this with the C# compiler that comes with Windows, so the language is C# 5.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

static class Program {
    [STAThread]
    static int Main(string[] args) {
        AppDomain.CurrentDomain.AssemblyResolve += (s, e) => new AssemblyName(e.Name).Name == "Microsoft.Web.WebView2.Core" ? Assembly.Load(Pack.Bytes("webview2")) : null;
        return Begin(args);
    }
    // Apart from Main, so that nothing asks for WebView2 before the line above has said where it is.
    [MethodImpl(MethodImplOptions.NoInlining)]
    static int Begin(string[] args) { return Studio.Run(args); }
}

static class Studio {
    public const string Name = "3xOrange Studio";
    public static string Own, Root, Data, Packs, Node, Loader, Address;
    public static string[] Options;
    public static uint Wake;
    public static Icon Face;
    public static CoreWebView2Environment Browser;

    public static int Run(string[] args) {
        // Beside its own source, data and strategy packs the program uses those; anywhere else it
        // brings its own copy and keeps everything in the user's local folder.
        var home = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\'); var source = File.Exists(Path.Combine(home, "server", "index.mjs"));
        Own = Option(args, "own") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Name);
        Root = source ? home : null;
        Data = Option(args, "data") ?? Beside(home, "data", source);
        Packs = Option(args, "packs") ?? Beside(home, "private", source);
        Options = new[] { "--data=" + Data, "--packs=" + Packs }.Concat(args.Where(a => a.StartsWith("--port="))).ToArray();
        bool first; var id = Name + " " + Key(Data);
        using (var only = new Mutex(true, "Local\\" + id, out first)) {
            Wake = Native.RegisterWindowMessage(id);
            // Already running with this data: bring that window forward instead.
            if (!first) { Native.AllowSetForegroundWindow(-1); Native.PostMessage((IntPtr)0xffff, Wake, IntPtr.Zero, IntPtr.Zero); return 0; }
            Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
            Face = new Icon(Pack.Open("icon")); Memory.Load(Path.Combine(Own, "window.txt"));
            using (var window = new MainWindow()) Application.Run(window);
        }
        return 0;
    }
    static string Beside(string home, string name, bool source) { var here = Path.Combine(home, name); return source || Directory.Exists(here) ? here : Path.Combine(Own, name); }
    static string Option(string[] args, string name) { var a = args.FirstOrDefault(x => x.StartsWith("--" + name + "=")); return a == null ? null : Path.GetFullPath(a.Substring(name.Length + 3).Trim('"')).TrimEnd('\\'); }
    static string Key(string text) { using (var hash = SHA256.Create()) return BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(text.ToLowerInvariant()))).Replace("-", "").Substring(0, 16); }

    public static void Prepare() {
        var runtime = Path.Combine(Own, "runtime"); Directory.CreateDirectory(Own);
        Node = Pack.Node(runtime); Loader = Pack.Loader(runtime); if (Root == null) Root = Pack.App(runtime);
        Pack.Tidy(runtime);
    }
    public static bool Ours(string uri) { return Address != null && uri != null && (uri == Address || uri.StartsWith(Address + "/", StringComparison.OrdinalIgnoreCase)); }
    public static void Shell(string what, string options = "") { try { Process.Start(new ProcessStartInfo(what, options) { UseShellExecute = true }); } catch (Exception e) { MessageBox.Show(e.Message, Name); } }
    // A page elsewhere belongs in the browser the user has chosen.
    public static void Outside(string uri) { if (uri != null && (uri.StartsWith("https://") || uri.StartsWith("http://"))) Shell(uri); }
}

// ---------- what travels inside the program ----------
static class Pack {
    static readonly Dictionary<string, string> stamps = Encoding.UTF8.GetString(Bytes("stamps")).Split('\n').Select(l => l.Trim().Split('=')).Where(p => p.Length == 2).ToDictionary(p => p[0], p => p[1]);
    public static Stream Open(string name) { return Assembly.GetExecutingAssembly().GetManifestResourceStream(name); }
    public static byte[] Bytes(string name) { using (var from = Open(name)) using (var all = new MemoryStream()) { from.CopyTo(all); return all.ToArray(); } }

    // Everything is unpacked once. The names carry a fingerprint, so a newer program brings its own.
    static string PlaceOf(string folder, string what) { return Path.Combine(folder, what + "-" + stamps[what] + (what == "node" ? ".exe" : "")); }
    public static bool Fresh(string folder) { return !File.Exists(PlaceOf(folder, "node")); }
    public static string Node(string folder) {
        return Once(PlaceOf(folder, "node"), to => { using (var from = new DeflateStream(Open("node"), CompressionMode.Decompress)) using (var file = File.Create(to)) from.CopyTo(file, 1 << 20); });
    }
    public static string Loader(string folder) { var place = PlaceOf(folder, "loader"); Once(Path.Combine(place, "WebView2Loader.dll"), to => File.WriteAllBytes(to, Bytes("loader"))); return place; }
    public static string App(string folder) {
        var place = PlaceOf(folder, "app"); var done = Path.Combine(place, "complete"); if (File.Exists(done)) return place;
        using (var from = new BinaryReader(new DeflateStream(Open("app"), CompressionMode.Decompress), Encoding.UTF8))
            for (var n = from.ReadInt32(); n > 0; n--) { var to = Path.Combine(place, from.ReadString().Replace('/', '\\')); var data = from.ReadBytes(from.ReadInt32()); Directory.CreateDirectory(Path.GetDirectoryName(to)); File.WriteAllBytes(to, data); }
        File.WriteAllText(done, ""); return place;
    }
    static string Once(string path, Action<string> write) {
        if (File.Exists(path)) return path; Directory.CreateDirectory(Path.GetDirectoryName(path));
        var part = path + "." + Process.GetCurrentProcess().Id + ".part"; write(part);
        try { File.Move(part, path); } catch (IOException) { File.Delete(part); if (!File.Exists(path)) throw; }
        return path;
    }
    // What an older program left behind; anything still in use stays for the next time.
    public static void Tidy(string folder) {
        foreach (var what in stamps.Keys) foreach (var old in Directory.GetFileSystemEntries(folder, what + "-*")) if (!old.StartsWith(PlaceOf(folder, what), StringComparison.OrdinalIgnoreCase))
            try { if (Directory.Exists(old)) Directory.Delete(old, true); else File.Delete(old); } catch (Exception) { }
    }
}

// ---------- the local service ----------
// The same Node.js program that `npm start` runs, without a console. It lives in a job of its own:
// however this program ends, the service ends with it.
sealed class Service {
    readonly Queue<string> tail = new Queue<string>(); readonly IntPtr job = Native.JobThatEndsWithUs(); Process process; Task<string> address; bool stopping;
    public event Action<string> Ended;
    public Task<string> Start(string node, string root, string[] options) {
        if (process != null && !process.HasExited) return address;
        var ready = new TaskCompletionSource<string>(); address = ready.Task; stopping = false; lock (tail) tail.Clear();
        var info = new ProcessStartInfo(node, string.Join(" ", new[] { "server/index.mjs", "--attached" }.Concat(options).Select(a => "\"" + a + "\""))) { WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8 };
        info.EnvironmentVariables.Remove("NODE_OPTIONS"); info.EnvironmentVariables.Remove("PORT");
        var mine = process = new Process { StartInfo = info, EnableRaisingEvents = true };
        DataReceivedEventHandler line = (s, e) => { if (e.Data == null) return; if (e.Data.StartsWith("READY ")) ready.TrySetResult(e.Data.Substring(6).Trim()); else lock (tail) { tail.Enqueue(e.Data); while (tail.Count > 14) tail.Dequeue(); } };
        mine.OutputDataReceived += line; mine.ErrorDataReceived += line;
        // Ending with 0 right after the address means: another one was already running, use that.
        mine.Exited += (s, e) => { mine.WaitForExit(); string last; lock (tail) last = string.Join("\n", tail); if (!ready.TrySetException(new Exception(last.Length > 0 ? last : "服务没有启动")) && !stopping && mine.ExitCode != 0 && Ended != null) Ended(last); };
        mine.Start(); Native.AssignProcessToJobObject(job, mine.Handle); mine.BeginOutputReadLine(); mine.BeginErrorReadLine();
        return address;
    }
    // Letting go of the line is the sign to write down the last changes and leave.
    public void Stop() { stopping = true; if (process == null) return; try { process.StandardInput.Close(); if (!process.WaitForExit(4000)) process.Kill(); } catch (Exception) { } }
}

// ---------- what is remembered between two starts ----------
static class Memory {
    static string file;
    public static Rectangle Place; public static bool Max, Dark = true; public static string Folder;
    public static Color Back = Color.FromArgb(15, 17, 18), Ink = Color.FromArgb(205, 210, 208);
    public static void Load(string path) {
        file = path;
        try {
            foreach (var line in File.ReadAllLines(path)) {
                var p = line.Split(' ');
                if (p[0] == "place") { var n = p.Skip(1).Select(x => int.Parse(x, CultureInfo.InvariantCulture)).ToArray(); Place = new Rectangle(n[0], n[1], n[2], n[3]); }
                else if (p[0] == "max") Max = p[1] == "1"; else if (p[0] == "folder") Folder = line.Substring(7); else if (p[0] == "theme") Theme(p);
            }
        } catch (Exception) { }
    }
    public static bool Theme(string[] p) {
        try { var back = ColorTranslator.FromHtml(p[2]); var ink = ColorTranslator.FromHtml(p[3]); Dark = p[1] != "light"; Back = back; Ink = ink; return true; } catch (Exception) { return false; }
    }
    static string Hex(Color c) { return string.Format("#{0:x2}{1:x2}{2:x2}", c.R, c.G, c.B); }
    public static void Save() {
        try { File.WriteAllLines(file, new[] { string.Format(CultureInfo.InvariantCulture, "place {0} {1} {2} {3}", Place.X, Place.Y, Place.Width, Place.Height), "max " + (Max ? 1 : 0), "theme " + (Dark ? "dark " : "light ") + Hex(Back) + " " + Hex(Ink), "folder " + Folder }); } catch (Exception) { }
    }
}

// ---------- windows ----------
class Window : Form {
    static readonly HashSet<string> saved = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    protected readonly Label note = new Label { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Microsoft YaHei UI", 10.5f), Padding = new Padding(40) };
    protected CoreWebView2Controller view; TaskCompletionSource<bool> flushed; protected bool leaving; bool full; Rectangle was; FormWindowState state;

    public Window() {
        AutoScaleMode = AutoScaleMode.None; Text = Studio.Name; Icon = Studio.Face; StartPosition = FormStartPosition.Manual; Controls.Add(note);
    }
    protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); Dress(); }
    public void Dress() {
        BackColor = note.BackColor = Memory.Back; note.ForeColor = Memory.Ink; if (!IsHandleCreated) return;
        int dark = Memory.Dark ? 1 : 0, back = ColorTranslator.ToWin32(Memory.Back), ink = ColorTranslator.ToWin32(Memory.Ink);
        Native.DwmSetWindowAttribute(Handle, 20, ref dark, 4); Native.DwmSetWindowAttribute(Handle, 35, ref back, 4); Native.DwmSetWindowAttribute(Handle, 36, ref ink, 4);   // the last two from Windows 11 on
        if (view != null) view.DefaultBackgroundColor = Memory.Back;
    }

    public async Task<CoreWebView2> Attach() {
        view = await Studio.Browser.CreateCoreWebView2ControllerAsync(Handle); view.DefaultBackgroundColor = Memory.Back; Fit();
        var core = view.CoreWebView2; var set = core.Settings; set.IsStatusBarEnabled = false; set.IsSwipeNavigationEnabled = false; set.IsPasswordAutosaveEnabled = false; set.IsGeneralAutofillEnabled = false; set.AreBrowserAcceleratorKeysEnabled = false;
        core.NavigationStarting += (s, e) => { if (Studio.Ours(e.Uri)) return; e.Cancel = true; Studio.Outside(e.Uri); };
        core.NavigationCompleted += (s, e) => {
            if (e.IsSuccess) { note.Visible = false; view.IsVisible = WindowState != FormWindowState.Minimized; if (ActiveForm == this) view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); }
            else if (e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled) Lost();            // cancelled: a link that went to the browser instead
        };
        core.DocumentTitleChanged += (s, e) => Text = string.IsNullOrEmpty(core.DocumentTitle) || core.DocumentTitle.StartsWith("127.0.0.1") ? Studio.Name : core.DocumentTitle;
        core.WindowCloseRequested += (s, e) => Close(); core.NewWindowRequested += OnNewWindow; core.DownloadStarting += OnDownload; core.WebMessageReceived += OnMessage; core.ProcessFailed += OnFailed;
        view.AcceleratorKeyPressed += OnKey; return core;
    }
    // Nobody answers at the address of the service.
    protected virtual void Lost() { leaving = true; Close(); }
    void Fit() { if (view == null || WindowState == FormWindowState.Minimized) return; view.Bounds = new Rectangle(Point.Empty, ClientSize); }
    protected override void OnResize(EventArgs e) { base.OnResize(e); if (view != null) view.IsVisible = WindowState != FormWindowState.Minimized && !note.Visible; Fit(); }
    protected override void OnMove(EventArgs e) { base.OnMove(e); if (view != null) view.NotifyParentWindowPositionChanged(); }
    protected override void OnActivated(EventArgs e) { base.OnActivated(e); if (view != null && !note.Visible) view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); }
    protected override void WndProc(ref Message m) {
        if (m.Msg == 0x02E0 && m.LParam != IntPtr.Zero) { var r = (Native.Rect)Marshal.PtrToStructure(m.LParam, typeof(Native.Rect)); Native.SetWindowPos(Handle, IntPtr.Zero, r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top, 0x14); }   // moved to a screen with another scale
        base.WndProc(ref m);
    }
    void OnKey(object s, CoreWebView2AcceleratorKeyPressedEventArgs e) {
        if (e.KeyEventKind != CoreWebView2KeyEventKind.KeyDown || e.PhysicalKeyStatus.WasKeyDown != 0) return;
        if (e.VirtualKey == 0x74) { e.Handled = true; view.CoreWebView2.Reload(); } else if (e.VirtualKey == 0x7A) { e.Handled = true; BeginInvoke(new Action(Full)); } else if (e.VirtualKey == 0x7B) { e.Handled = true; view.CoreWebView2.OpenDevToolsWindow(); }   // F5, F11, F12
    }
    void Full() {
        full = !full;
        if (full) { state = WindowState; was = state == FormWindowState.Normal ? Bounds : RestoreBounds; WindowState = FormWindowState.Normal; FormBorderStyle = FormBorderStyle.None; Bounds = Screen.FromControl(this).Bounds; }
        else { FormBorderStyle = FormBorderStyle.Sizable; Bounds = was; WindowState = state; }
    }
    protected Rectangle Whereabouts(out bool max) { max = full ? state == FormWindowState.Maximized : WindowState == FormWindowState.Maximized; return full ? was : WindowState == FormWindowState.Normal ? Bounds : RestoreBounds; }

    // A module in a window of its own.
    async void OnNewWindow(object s, CoreWebView2NewWindowRequestedEventArgs e) {
        e.Handled = true; if (!Studio.Ours(e.Uri)) { Studio.Outside(e.Uri); return; }
        var wait = e.GetDeferral(); var scale = Native.Scale(Handle); var f = e.WindowFeatures; var room = Screen.FromControl(this).WorkingArea; var n = Application.OpenForms.Count;
        var child = new Window { ClientSize = new Size(Math.Min(room.Width - 40, (int)((f.HasSize ? f.Width : 960) * scale)), Math.Min(room.Height - 60, (int)((f.HasSize ? f.Height : 640) * scale))), MinimumSize = new Size((int)(320 * scale), (int)(240 * scale)) };
        child.Location = new Point(Math.Max(room.Left, Math.Min(room.Right - child.Width, Left + (Width - child.Width) / 2 + n * 28)), Math.Max(room.Top, Math.Min(room.Bottom - child.Height, Top + (Height - child.Height) / 2 + n * 28)));
        try { child.Show(); e.NewWindow = await child.Attach(); } catch (Exception error) { child.leaving = true; child.Close(); MessageBox.Show(this, error.Message, Studio.Name); }
        wait.Complete();
    }
    // Saving asks where, as programs do; the page is told when the file is there.
    void OnDownload(object s, CoreWebView2DownloadStartingEventArgs e) {
        var wait = e.GetDeferral(); e.Handled = true;
        BeginInvoke(new Action(() => {
            try {
                var name = Path.GetFileName(e.ResultFilePath); var kind = Path.GetExtension(name).TrimStart('.').ToLowerInvariant();
                using (var ask = new SaveFileDialog { FileName = name, Filter = (kind.Length > 0 ? kind.ToUpperInvariant() + " 文件|*." + kind + "|" : "") + "所有文件|*.*", InitialDirectory = Memory.Folder != null && Directory.Exists(Memory.Folder) ? Memory.Folder : Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), OverwritePrompt = true }) {
                    if (ask.ShowDialog(this) != DialogResult.OK) { e.Cancel = true; return; }
                    var path = ask.FileName; var work = e.DownloadOperation; Memory.Folder = Path.GetDirectoryName(path); e.ResultFilePath = path;
                    work.StateChanged += (a, b) => { if (work.State == CoreWebView2DownloadState.Completed) { saved.Add(path); Tell("saved " + path); } else if (work.State == CoreWebView2DownloadState.Interrupted) MessageBox.Show(this, "没有保存成功：" + path, Studio.Name); };
                }
            } catch (Exception error) { e.Cancel = true; MessageBox.Show(this, error.Message, Studio.Name); } finally { wait.Complete(); }
        }));
    }
    void Tell(string text) { try { view.CoreWebView2.PostWebMessageAsString(text); } catch (Exception) { } }
    void OnMessage(object s, CoreWebView2WebMessageReceivedEventArgs e) {
        string text; try { text = e.TryGetWebMessageAsString(); } catch (ArgumentException) { return; }
        if (!Studio.Ours(e.Source)) return; var rest = text.Substring(text.IndexOf(' ') + 1);
        if (text == "flushed") { if (flushed != null) flushed.TrySetResult(true); }
        else if (text == "folder") Studio.Shell(Studio.Data);
        else if (text.StartsWith("theme ")) { if (Memory.Theme(text.Split(' '))) foreach (var w in Application.OpenForms.OfType<Window>().ToArray()) w.Dress(); }
        else if (text.StartsWith("open ") && saved.Contains(rest)) Studio.Shell(rest);
    }
    protected virtual void OnFailed(object s, CoreWebView2ProcessFailedEventArgs e) {
        if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) { leaving = true; BeginInvoke(new Action(Close)); }
        else if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) BeginInvoke(new Action(() => { try { view.CoreWebView2.Reload(); } catch (Exception) { } }));
    }

    // The page keeps its last changes for a moment before it writes them down; closing waits for that.
    public Task Flush() { flushed = new TaskCompletionSource<bool>(); Tell("closing"); return Task.WhenAny(flushed.Task, Task.Delay(1500)); }
    public void Done() { leaving = true; Close(); }
    protected virtual async Task Finish() { await Flush(); }
    protected override void OnFormClosing(FormClosingEventArgs e) {
        base.OnFormClosing(e); if (leaving || view == null || e.CloseReason == CloseReason.WindowsShutDown) return;
        e.Cancel = true; leaving = true; Go();
    }
    async void Go() { Hide(); await Finish(); Close(); }
    protected override void OnFormClosed(FormClosedEventArgs e) { if (view != null) try { view.Close(); } catch (Exception) { } base.OnFormClosed(e); }
}

sealed class MainWindow : Window {
    readonly Service service = new Service(); readonly Button again = new Button { Text = "再试一次", AutoSize = true, FlatStyle = FlatStyle.Flat, Visible = false, Font = new Font("Microsoft YaHei UI", 9.5f), Padding = new Padding(10, 4, 10, 4) };
    public MainWindow() {
        var room = Screen.PrimaryScreen.WorkingArea; var place = Memory.Place; var scale = room.Width > 0 ? Native.Scale(IntPtr.Zero) : 1; MinimumSize = new Size((int)(420 * scale), (int)(320 * scale));
        if (place.Width < 200 || !Screen.AllScreens.Any(x => Rectangle.Intersect(x.WorkingArea, place).Width > 120 && Rectangle.Intersect(x.WorkingArea, place).Height > 80)) { var size = new Size(room.Width * 22 / 25, room.Height * 22 / 25); place = new Rectangle(room.Left + (room.Width - size.Width) / 2, room.Top + (room.Height - size.Height) / 2, size.Width, size.Height); }
        Bounds = place; if (Memory.Max) WindowState = FormWindowState.Maximized;
        Controls.Add(again); again.BringToFront(); again.Click += (s, e) => { again.Visible = false; Begin(); };
        service.Ended += last => { try { BeginInvoke(new Action(() => { if (!leaving) Fail("后台服务意外停止了。", last); })); } catch (InvalidOperationException) { } };
    }
    protected override void OnShown(EventArgs e) { base.OnShown(e); Begin(); }
    protected override void WndProc(ref Message m) {
        if (Studio.Wake != 0 && m.Msg == Studio.Wake && !leaving) { if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; Activate(); Native.SetForegroundWindow(Handle); }
        base.WndProc(ref m);
    }
    async void Begin() {
        Say(Pack.Fresh(Path.Combine(Studio.Own, "runtime")) ? "第一次启动，正在解开程序文件…" : "正在启动…");
        try {
            await Task.Run(new Action(Studio.Prepare));
            var there = Browser(); var answer = service.Start(Studio.Node, Studio.Root, Studio.Options);
            if (there) { Studio.Browser = Studio.Browser ?? await CoreWebView2Environment.CreateAsync(null, Path.Combine(Studio.Own, "WebView2")); }
            Studio.Address = (await answer).TrimEnd('/');
            // Without the WebView2 of Windows 10 and 11 the browser has to do; this window then only keeps the service going.
            if (!there) { Say("这台电脑没有 WebView2，已经改用浏览器打开。\n关掉这个窗口就是退出。"); Studio.Shell(Studio.Address); return; }
            var core = view == null ? await Attach() : view.CoreWebView2; core.Navigate(Studio.Address + "/");
        } catch (Exception error) { Fail("没有启动成功。", error.Message); }
    }
    protected override void Lost() { Fail("后台服务没有回应。", "可能是另一个 3xOrange Studio 已经关掉了，点“再试一次”会重新启动。"); }
    static bool Browser() { try { CoreWebView2Environment.SetLoaderDllFolderPath(Studio.Loader); } catch (InvalidOperationException) { } try { return !string.IsNullOrEmpty(CoreWebView2Environment.GetAvailableBrowserVersionString()); } catch (WebView2RuntimeNotFoundException) { return false; } }
    void Say(string text) { note.Text = text; note.Visible = true; if (view != null) view.IsVisible = false; }
    void Fail(string what, string why) { Say(what + "\n\n" + why); again.Visible = true; again.ForeColor = Memory.Ink; again.Anchor = AnchorStyles.None; again.Location = new Point((ClientSize.Width - again.Width) / 2, Math.Min(ClientSize.Height - again.Height - 16, ClientSize.Height / 2 + TextRenderer.MeasureText(note.Text, note.Font, new Size(ClientSize.Width - 80, 0), TextFormatFlags.WordBreak).Height / 2 + 18)); }
    protected override void OnFailed(object s, CoreWebView2ProcessFailedEventArgs e) {
        if (e.ProcessFailedKind != CoreWebView2ProcessFailedKind.BrowserProcessExited) { base.OnFailed(s, e); return; }
        BeginInvoke(new Action(async () => { view = null; Studio.Browser = null; service.Stop(); await Task.Delay(300); Begin(); }));
    }
    // Closing the main window closes the studio, and with it the modules in windows of their own.
    protected override async Task Finish() {
        Memory.Place = Whereabouts(out Memory.Max); Memory.Save(); var others = Application.OpenForms.OfType<Window>().Where(w => w != this).ToArray();
        foreach (var w in others) { w.Hide(); } await Task.WhenAll(others.Select(w => w.Flush()).Concat(new[] { Flush() }));
        foreach (var w in others) w.Done();
    }
    protected override void OnFormClosed(FormClosedEventArgs e) { base.OnFormClosed(e); service.Stop(); }
}

// ---------- Windows itself ----------
static class Native {
    [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] struct Basic { public long A, B; public uint Flags; public UIntPtr C, D; public uint E; public UIntPtr F; public uint G, H; }
    [StructLayout(LayoutKind.Sequential)] struct Limits { public Basic Basic; public ulong A, B, C, D, E, F; public UIntPtr G, H, I, J; }
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern uint RegisterWindowMessage(string name);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr window, uint message, IntPtr a, IntPtr b);
    [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int process);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr window);
    [DllImport("user32.dll")] static extern uint GetDpiForSystem();
    [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr window, int what, ref int value, int size);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr security, string name);
    [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int what, ref Limits limits, int size);
    [DllImport("kernel32.dll")] public static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    public static double Scale(IntPtr window) { try { return (window == IntPtr.Zero ? GetDpiForSystem() : GetDpiForWindow(window)) / 96.0; } catch (EntryPointNotFoundException) { return 1; } }
    public static IntPtr JobThatEndsWithUs() { var job = CreateJobObject(IntPtr.Zero, null); var limits = new Limits(); limits.Basic.Flags = 0x2000; SetInformationJobObject(job, 9, ref limits, Marshal.SizeOf(typeof(Limits))); return job; }
}
