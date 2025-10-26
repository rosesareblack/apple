import {
  Component,
  ChangeDetectionStrategy,
  signal,
  ViewChild,
  ElementRef,
  AfterViewInit,
  inject,
  effect,
  computed,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { GeminiService } from './services/gemini.service';
import { FormsModule } from '@angular/forms';

// This tells TypeScript that 'monaco' is a global variable.
declare const monaco: any;

interface ConsoleMessage {
  type: 'log' | 'warn' | 'error' | 'info';
  message: string;
  timestamp: string;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent implements AfterViewInit {
  @ViewChild('editorContainer') editorContainer!: ElementRef;
  private editor?: any; // monaco.editor.IStandaloneCodeEditor;
  private geminiService = inject(GeminiService);

  // --- State Signals ---
  isLoading = signal(false); // For AI operations
  isExecuting = signal(false); // For code execution
  activeTab = signal<'explain' | 'refactor' | 'generate'>('explain');
  aiResponse = signal('');
  generatePrompt = signal('');

  languages = signal([
    { id: 'typescript', name: 'TypeScript' },
    { id: 'javascript', name: 'JavaScript' },
    { id: 'python', name: 'Python' },
    { id: 'html', name: 'HTML' },
    { id: 'css', name: 'CSS' },
  ]);
  selectedLanguage = signal('typescript');
  
  consoleMessages = signal<ConsoleMessage[]>([]);
  iframeSrcDoc = signal<string | null>(null);
  
  isRunnable = computed(() => this.selectedLanguage() !== 'python');

  private initialCode = `// Welcome to the AI Code Editor!
// Select a language, write some code, and click "Run".

function greet(name) {
  console.log(\`Hello, \${name}!\`);
  console.log('Try editing the code and running again.');
}

greet('Developer');`;

  private code = this.initialCode;

  constructor() {
    effect(() => {
      if (this.editor) {
        monaco.editor.setModelLanguage(this.editor.getModel(), this.selectedLanguage());
      }
    });
  }

  ngAfterViewInit(): void {
    const amdLoader = (<any>window).require;
    if (amdLoader) {
      amdLoader.config({
        paths: {
          'vs': 'https://unpkg.com/monaco-editor@0.49.0/min/vs'
        }
      });
      amdLoader(['vs/editor/editor.main'], () => {
        this.initMonaco();
      });
    } else {
      console.error('Monaco editor loader not found.');
    }
  }

  private initMonaco(): void {
    if (this.editorContainer.nativeElement) {
      this.editor = monaco.editor.create(this.editorContainer.nativeElement, {
        value: this.code,
        language: this.selectedLanguage(),
        theme: 'vs-dark',
        automaticLayout: true,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        fontSize: 14,
        roundedSelection: false,
      });

      this.editor.getModel()?.onDidChangeContent(() => {
        this.code = this.editor.getValue();
      });
    }
  }
  
  // --- UI Actions ---
  setActiveTab(tab: 'explain' | 'refactor' | 'generate'): void {
    this.activeTab.set(tab);
    this.aiResponse.set('');
  }

  onLanguageChange(event: Event): void {
    const selectElement = event.target as HTMLSelectElement;
    this.selectedLanguage.set(selectElement.value);
  }
  
  // --- Execution Actions ---
  
  clearConsole(): void {
    this.consoleMessages.set([]);
    this.iframeSrcDoc.set(null);
  }

  runCode(): void {
    if (!this.isRunnable() || this.isExecuting()) return;

    this.isExecuting.set(true);
    this.clearConsole();

    const lang = this.selectedLanguage();
    const codeToRun = this.editor.getValue();

    this.addConsoleMessage('info', `Executing ${lang} code...`);

    // Use a short timeout to allow the UI to update before blocking the main thread
    setTimeout(() => {
      try {
        if (lang === 'javascript' || lang === 'typescript') {
          this.executeJs(codeToRun);
        } else if (lang === 'html') {
          this.renderHtml(codeToRun);
        } else if (lang === 'css') {
          this.renderCss(codeToRun);
        }
      } catch (e: any) {
        this.addConsoleMessage('error', e.message);
      } finally {
        this.isExecuting.set(false);
      }
    }, 50);
  }

  private addConsoleMessage(type: ConsoleMessage['type'], message: string): void {
    const timestamp = new Date().toLocaleTimeString();
    this.consoleMessages.update(messages => [...messages, { type, message, timestamp }]);
  }

  private executeJs(code: string): void {
    const originalConsole = { ...console };
    const customConsole = {
      log: (...args: any[]) => this.addConsoleMessage('log', args.map(arg => this.formatArg(arg)).join(' ')),
      warn: (...args: any[]) => this.addConsoleMessage('warn', args.map(arg => this.formatArg(arg)).join(' ')),
      error: (...args: any[]) => this.addConsoleMessage('error', args.map(arg => this.formatArg(arg)).join(' ')),
    };

    try {
      Object.assign(console, customConsole);
      const runner = new Function(code);
      runner();
    } finally {
      Object.assign(console, originalConsole);
    }
  }

  private formatArg(arg: any): string {
    if (typeof arg === 'object' && arg !== null) {
      try {
        return JSON.stringify(arg, null, 2);
      } catch {
        return '[Circular Object]';
      }
    }
    return String(arg);
  }

  private renderHtml(code: string): void {
    this.iframeSrcDoc.set(code);
    this.addConsoleMessage('info', 'HTML rendered in the output frame.');
  }

  private renderCss(code: string): void {
    const html = `
      <html>
        <head><style>${code}</style></head>
        <body style="font-family: sans-serif; color: #f0f0f0; padding: 1rem;">
          <h1>Styled Content</h1>
          <p>This is a paragraph styled by the CSS you provided.</p>
          <div class="card">
            <h2>Sample Card</h2>
            <p>Apply your styles to elements like this.</p>
            <button>Click Me</button>
          </div>
        </body>
      </html>
    `;
    this.iframeSrcDoc.set(html);
    this.addConsoleMessage('info', 'CSS applied to sample content in the output frame.');
  }

  // --- AI Operations ---
  async handleExplainCode(): Promise<void> {
    if (this.isLoading() || !this.code.trim()) return;
    this.isLoading.set(true);
    this.aiResponse.set('');
    try {
      const result = await this.geminiService.explainCode(this.code, this.selectedLanguage());
      this.aiResponse.set(result);
    } catch (error) {
      this.aiResponse.set('An error occurred. Please check the console.');
      console.error(error);
    } finally {
      this.isLoading.set(false);
    }
  }

  async handleRefactorCode(): Promise<void> {
    if (this.isLoading() || !this.code.trim()) return;
    this.isLoading.set(true);
    this.aiResponse.set('Refactoring in progress...');
    try {
      const refactoredCode = await this.geminiService.refactorCode(this.code, this.selectedLanguage());
      if (this.editor) {
        this.editor.setValue(refactoredCode);
        this.code = refactoredCode;
      }
      this.aiResponse.set('Code refactored successfully!');
    } catch (error) {
      this.aiResponse.set('An error occurred during refactoring. Please check the console.');
      console.error(error);
    } finally {
      this.isLoading.set(false);
    }
  }

  async handleGenerateCode(): Promise<void> {
    if (this.isLoading() || !this.generatePrompt().trim()) return;
    this.isLoading.set(true);
    this.aiResponse.set('Generating code...');
    try {
      const generatedCode = await this.geminiService.generateCode(this.generatePrompt(), this.selectedLanguage());
      if (this.editor) {
        this.editor.setValue(generatedCode);
        this.code = generatedCode;
      }
      this.aiResponse.set('Code generated successfully!');
    } catch (error) {
      this.aiResponse.set('An error occurred during code generation. Please check the console.');
      console.error(error);
    } finally {
      this.isLoading.set(false);
    }
  }
}
