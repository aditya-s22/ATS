import express from "express";
import multer from "multer";
import cors from "cors";
import dotenv from "dotenv";
import pdfParse from "pdf-parse";
import Tesseract from "tesseract.js";
import { GoogleGenerativeAI } from "@google/generative-ai";

dotenv.config();

const server = express();
// Use the port from .env or default to 3000
const PORT = process.env.PORT || 3000;

// IMPORTANT: CORS must be before routes
server.use(cors()); 
server.use(express.json());
server.use(express.static('public'));

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

async function askGeminiForJSON(prompt) {
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
    const result = await model.generateContent(prompt);
    const raw = result.response.text();
    
    // Improved cleaning logic for JSON
    const cleaned = raw.replace(/```json/g, "").replace(/```/g, "").trim();
    return JSON.parse(cleaned);
}

const upload = multer({ storage: multer.memoryStorage() });

server.post("/resume/upload", upload.single("resume"), async (req, res) => {
    console.log("--- New Upload Request Received ---");
    try {
        if (!req.file) return res.status(400).json({ error: "No file provided" });

        const targetRole = req.body.targetRole || "Software Developer";
        let resumeText = "";

        // 1. PDF Extract
        try {
            const data = await pdfParse(req.file.buffer);
            resumeText = data.text.trim();
            console.log("PDF parsed successfully.");
        } catch (e) {
            console.log("PDF parse failed, skipping to OCR.");
        }

        // 2. OCR Fallback
        if (resumeText.length < 50) {
            console.log("Running OCR...");
            const ocrResult = await Tesseract.recognize(req.file.buffer, 'eng');
            resumeText = ocrResult.data.text.trim();
        }

        if (resumeText.length < 50) {
            return res.status(400).json({ error: "Resume text too short to analyze." });
        }

        // 3. AI Analysis
        console.log("Calling Gemini...");
        const prompt = `Analyze this resume for ${targetRole}. Return valid JSON with: atsScore (number), strengths (array), weakAreas (array), missingSkills (array), projectGaps (array), quickFixes (array), oneLineVerdict (string). Resume: ${resumeText}`;
        
        const analysis = await askGeminiForJSON(prompt);
        console.log("Analysis successful!");

        res.json({ analysis });

    } catch (err) {
        console.error("SERVER ERROR:", err.message);
        res.status(500).json({ error: "Server error: " + err.message });
    }
});

server.listen(PORT, () => console.log(`Backend running on http://localhost:${PORT}`));