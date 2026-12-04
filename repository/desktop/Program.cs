using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("孔序 · Perfora Studio")]
[assembly: AssemblyDescription("离线参数化孔板编辑器")]
[assembly: AssemblyProduct("孔序")]
[assembly: AssemblyCopyright("Copyright (c) 2026 sharwe")]
[assembly: AssemblyVersion("2.12.0.0")]

static class Program {
    internal static readonly string Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "PerforaStudio");
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    static byte[] Read(string resource) {
        using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(resource))
        using (var data = new MemoryStream()) { stream.CopyTo(data); return data.ToArray(); }
    }
    internal static void Extract(string resource, string path) {
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        byte[] data = Read(resource);
        if (File.Exists(path) && File.ReadAllBytes(path).SequenceEqual(data)) return;
        var temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        File.WriteAllBytes(temp, data);
        try { if (File.Exists(path)) File.Replace(temp,path,null); else File.Move(temp,path); }
        catch (IOException) { if (!File.Exists(path) || !File.ReadAllBytes(path).SequenceEqual(data)) throw; }
        finally { if (File.Exists(temp)) File.Delete(temp); }
    }
    [STAThread] static void Main() {
        AppDomain.CurrentDomain.AssemblyResolve += (s,e) => {
            string n = new AssemblyName(e.Name).Name;
            return (n == "Microsoft.Web.WebView2.Core" || n == "Microsoft.Web.WebView2.WinForms")
                ? Assembly.Load(Read(n+".dll")) : null;
        };
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        try { Start(); }
        catch(Exception ex) { MessageBox.Show(ex.Message, "孔序启动失败", MessageBoxButtons.OK, MessageBoxIcon.Error); }
    }
    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    static void Start() {
        var root = Path.Combine(Home, "app", "2.12.0");
        string html = Path.Combine(root, "www", "index.html");
        Extract("editor", html);
        Extract("loader", Path.Combine(root, "WebView2Loader.dll"));
        Extract("license", Path.Combine(root, "WebView2-LICENSE.txt"));
        Extract("notice", Path.Combine(root, "WebView2-NOTICE.txt"));
        CoreWebView2Environment.SetLoaderDllFolderPath(root);
        Application.Run(new Editor(Path.GetDirectoryName(html)));
    }
}

sealed class Editor : Form {
    const string Page = "https://perfora.example/index.html";
    readonly WebView2 view = new WebView2();
    readonly string assets;
    public Editor(string assets) {
        this.assets = assets;
        Text = "孔序 Perfora Studio 2.12.0";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        MinimumSize = new Size(800,560);
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(1350,880);
        WindowState = FormWindowState.Maximized;
        BackColor = Color.FromArgb(26,26,28);
        view.Dock = DockStyle.Fill;
        view.DefaultBackgroundColor = BackColor;
        Controls.Add(view);
        Shown += Init;
    }
    async void Init(object sender, EventArgs args) {
        try {
            var env = await CoreWebView2Environment.CreateAsync(null,Path.Combine(Program.Home,"Profile"));
            await view.EnsureCoreWebView2Async(env);
            var w = view.CoreWebView2;
            w.SetVirtualHostNameToFolderMapping("perfora.example",assets,CoreWebView2HostResourceAccessKind.Deny);
            w.Settings.AreHostObjectsAllowed = false;
            w.Settings.IsWebMessageEnabled = false;
            w.Settings.IsStatusBarEnabled = false;
            w.NewWindowRequested += (s,e) => e.Handled = true;
            w.NavigationStarting += (s,e) => { if (e.Uri.Split('#')[0] != Page) e.Cancel = true; };
            w.DownloadStarting += SaveDrawing;
            w.Navigate(Page);
        } catch (Exception ex) {
            if (IsDisposed) return;
            MessageBox.Show(this,"无法打开编辑器。请确认已安装 Microsoft Edge WebView2 Runtime（x64），且本地应用数据目录可写。\n\n"+ex.Message,
                Text, MessageBoxButtons.OK,MessageBoxIcon.Error); Close();
        }
    }
    void SaveDrawing(object sender, CoreWebView2DownloadStartingEventArgs e) {
        var name = Path.GetFileName(e.ResultFilePath);
        var ext = Path.GetExtension(name).ToLowerInvariant();
        e.Handled = true;
        if (ext != ".svg" && ext != ".dxf") { e.Cancel = true; return; }
        var deferral = e.GetDeferral();
        BeginInvoke((Action)(() => {
            try {
                using (var picker = new SaveFileDialog {
                    Title = "保存孔板图纸", FileName = name, DefaultExt = ext.Substring(1),
                    Filter = ext.Substring(1).ToUpperInvariant()+" 图纸|*"+ext, RestoreDirectory = true
                }) {
                    if (picker.ShowDialog(this) == DialogResult.OK) e.ResultFilePath = picker.FileName;
                    else e.Cancel = true;
                }
            } catch(Exception ex) { e.Cancel = true; MessageBox.Show(this,ex.Message,Text); }
            finally { deferral.Complete(); }
        }));
    }
}
