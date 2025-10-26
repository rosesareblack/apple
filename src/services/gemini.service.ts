import { Injectable } from '@angular/core';
import { GoogleGenAI } from '@google/genai';

@Injectable({
  providedIn: 'root',
})
export class GeminiService {
  private ai: GoogleGenAI;
  private model = 'gemini-2.5-flash';

  constructor() {
    if (!process.env.API_KEY) {
        console.error("API_KEY environment variable not set.");
    }
    this.ai = new GoogleGenAI({ apiKey: process.env.API_KEY! });
  }

  private async generateContent(prompt: string): Promise<string> {
    try {
      const response = await this.ai.models.generateContent({
        model: this.model,
        contents: prompt,
      });
      return response.text;
    } catch (error) {
      console.error('Error generating content:', error);
      return 'An error occurred while communicating with the AI. Please check the console for details.';
    }
  }

  async explainCode(code: string, language: string): Promise<string> {
    const prompt = `
      You are an expert code reviewer. Explain the following ${language} code snippet in a clear and concise way.
      Focus on its purpose, how it works, and any key patterns or concepts it uses.
      Format your response using markdown.

      -- Code --
      \`\`\`${language}
      ${code}
      \`\`\`
    `;
    return this.generateContent(prompt);
  }

  async refactorCode(code: string, language: string): Promise<string> {
    const prompt = `
      You are an expert software engineer. Refactor the following ${language} code for clarity, performance, and best practices.
      Return only the refactored code inside a single markdown code block. Do not include any explanation or preamble.

      -- Code --
      \`\`\`${language}
      ${code}
      \`\`\`
    `;
    const rawResponse = await this.generateContent(prompt);
    const codeBlockMatch = rawResponse.match(/```(?:\w+)?\n([\s\S]+)\n```/);
    return codeBlockMatch ? codeBlockMatch[1].trim() : "Could not extract refactored code from the AI's response.";
  }

  async generateCode(userPrompt: string, language: string): Promise<string> {
    const prompt = `
      You are an expert code generator. Based on the following request, generate a high-quality, functional code snippet in ${language}.
      Return only the generated code inside a single markdown code block. Do not include any explanation or preamble.

      -- Request --
      ${userPrompt}
    `;
    const rawResponse = await this.generateContent(prompt);
    const codeBlockMatch = rawResponse.match(/```(?:\w+)?\n([\s\S]+)\n```/);
    return codeBlockMatch ? codeBlockMatch[1].trim() : `// AI could not generate code for the prompt.`;
  }
}
