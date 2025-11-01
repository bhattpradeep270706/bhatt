# Auto Notes & Summarizer

A powerful web application that transforms lengthy lectures and articles into intelligent, multi-level summaries using advanced NLP techniques.

## Features

- 📝 **Text Input**: Paste articles or lecture transcripts directly
- 🎤 **Audio Recording**: Record audio directly from your browser (requires microphone permission)
- 🎙️ **Audio File Transcription**: Upload and transcribe audio files (.mp3, .wav, .m4a, .ogg, .webm)
- 📁 **File Upload**: Drag and drop files or use the file browser
  - **Text Files** (.txt)
  - **PDF Documents** (.pdf) - Full text extraction from all pages
  - **PowerPoint Presentations** (.pptx) - Extracts text from slides and notes
  - **Audio Files** (.mp3, .wav, .m4a, .ogg, .webm) - Speech-to-text transcription
- 🎯 **Multi-Level Summaries**:
  - Core Points (most important ideas)
  - Secondary Insights (supporting details)
  - Theme Tags (automatic topic extraction)
- 💡 **Interactive Points**: Click to expand each point for:
  - Examples and use cases
  - Related questions for deeper understanding
- 📊 **Statistics Dashboard**: View summary metrics at a glance
- 📥 **Export Functionality**: Download summaries as text files

## How to Use

1. **Open the Application**: Simply open `index.html` in your web browser
2. **Choose Input Method**:
   - **Text Tab**: Paste your article or lecture transcript
   - **Audio Tab**: Record audio directly or upload audio files for transcription
   - **File Upload**: Drag and drop files onto the upload area
     - PDF files will automatically extract text from all pages
     - PPTX files will extract text from slides and notes
     - Audio files can be transcribed using Web Speech API (works best in Chrome/Edge)
     - Text files are loaded directly into the text area
3. **Generate Summary**: Click "Generate Summary" or "Process Audio"
4. **Explore Results**: 
   - Review core points and secondary insights
   - Click the ▼ button on any point to see examples and questions
   - Browse theme tags to see related concepts
5. **Export**: Click "Export Summary" to download your notes

## Technical Details

### NLP Processing

The application uses advanced semantic analysis including:
- **TF-IDF scoring** for sentence importance
- **Keyword extraction** for theme identification
- **Context-aware summarization** that preserves technical terms
- **Multi-layer parsing** to handle complex, technical content

### Browser Compatibility

- Works in all modern browsers (Chrome, Firefox, Safari, Edge)
- Audio recording requires HTTPS or localhost
- File upload supports:
  - **Text**: `.txt`
  - **Documents**: `.pdf`, `.pptx`
  - **Audio**: `.mp3`, `.wav`, `.m4a`, `.ogg`, `.webm` (with transcription support)
- Requires internet connection for PDF.js and JSZip libraries (loaded from CDN)
- Web Speech API requires Chrome, Edge, or other Chromium-based browsers for audio transcription

## Limitations & Future Enhancements

### Current Limitations:
- Audio file transcription uses Web Speech API, which works by playing audio through speakers and listening via microphone (works best in Chrome/Edge browsers)
- For production use, consider backend services like OpenAI Whisper API or Google Cloud Speech-to-Text for more accurate file-based transcription
- Real-time microphone recording provides the best transcription accuracy
- Old PPT format (.ppt) is not directly supported - convert to PPTX first
- Image-based PDFs (scanned documents) cannot extract text without OCR
- Encrypted or password-protected PDFs may not work

### Potential Enhancements:
- Integration with cloud NLP APIs for more accurate summaries
- Support for multiple languages
- Customizable summary length (short/medium/long)
- Search functionality within summaries
- Related content suggestions
- Collaborative features (share summaries)

## Demo Example

Try pasting a deep learning lecture transcript:
```
"Today we'll explore neural networks, starting with feedforward networks. 
These use multiple layers of interconnected neurons. Convolutional Neural 
Networks (CNNs) excel at image processing tasks such as object recognition 
and medical image analysis. Recurrent Neural Networks (RNNs) process sequential 
data, making them ideal for natural language processing and speech recognition. 
The transformer architecture introduced attention mechanisms, revolutionizing 
machine translation and language modeling."
```

This will generate:
- **Core Points**: Main concepts (neural networks, CNNs, RNNs, transformers)
- **Secondary Insights**: Supporting details and connections
- **Theme Tags**: neural, network, convolutional, recurrent, transformer, etc.

## File Structure

```
BHATT/
├── index.html      # Main HTML structure
├── styles.css      # Styling and responsive design
├── app.js          # Core functionality and NLP processing
└── README.md       # This file
```

## Getting Started

No installation required! Just:
1. Download all files to a folder
2. Open `index.html` in your web browser
3. Start summarizing!

For local development, you can use a simple HTTP server:
```bash
# Python
python -m http.server 8000

# Node.js
npx http-server
```

Then visit `http://localhost:8000`

## License

This project is provided as-is for educational and personal use.

