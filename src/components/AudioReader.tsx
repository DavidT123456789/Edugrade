import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Play, Pause, ChevronRight } from "lucide-react";

interface AudioReaderProps {
  id: string;
  text: string;
  label?: string;
}

export function AudioReader({ id, text, label = "Écouter" }: AudioReaderProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [rate, setRate] = useState(1); // Playback rate (speed)
  const [selectedVoice, setSelectedVoice] = useState<SpeechSynthesisVoice | null>(null);

  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  // Clean markdown format & convert abbreviations for maximum oral fluidity in French
  const getCleanSpeechText = (rawText: string): string => {
    if (!rawText) return "";
    
    let cleaned = rawText
      .replace(/\*\*(.*?)\*\*/g, "$1") // Bold
      .replace(/\*(.*?)\*/g, "$1")     // Italic
      .replace(/__(.*?)__/g, "$1")     // Bold underscore
      .replace(/_(.*?)_/g, "$1")       // Italic underscore
      .replace(/`([^`]+)`/g, "$1")     // Inline code
      .replace(/&rdquo;/g, "")         // HTML entities
      .replace(/&ldquo;/g, "")
      .replace(/&amp;/g, "et")
      .replace(/^[-*+]\s+/gm, ", ");   // Replace bullet points with soft speech pauses

    // Pause formatting helpers
    cleaned = cleaned.replace(/\s*;\s*/g, ", ");
    
    // Natural transitions for French school grading terms and scientific formulas
    cleaned = cleaned
      .replace(/\bA1\b/g, "niveau A 1")
      .replace(/\bA2\b/g, "niveau A 2")
      .replace(/\bB1\b/g, "niveau B 1")
      .replace(/\bB2\b/g, "niveau B 2")
      .replace(/\bC1\b/g, "niveau C 1")
      .replace(/\bC2\b/g, "niveau C 2")
      .replace(/\bS\.V\.T\b/gi, "S V T")
      .replace(/\bSVT\b/gi, "S V T")
      .replace(/\bH\.P\b/gi, "haut potentiels")
      .replace(/\bex\b\s*:\s*/gi, "par exemple : ")
      .replace(/\bex\b\s+/gi, "exemple ")
      .replace(/\bexo\b/gi, "exercice")
      .replace(/\bQC\b/gi, "question de cours")
      .replace(/\bQCM\b/gi, "Q C M")
      .replace(/m³\/jour/gi, "mètres cubes par jour")
      .replace(/m³/g, "mètres cubes")
      .replace(/\bMJ\b/g, "mégajoules")
      .replace(/\bkWh\b/gi, "kilowattheures")
      .replace(/%/g, " pourcent")
      .replace(/[\u00D7x\*]/g, " fois ") // Multiplications
      .replace(/\s+=\s+/g, " est égal à ") // Equal signs in formulas
      .replace(/\b\/\b/g, " sur ");

    return cleaned.trim();
  };

  // Find the absolute best French voice automatically
  useEffect(() => {
    if (typeof window === "undefined" || !window.speechSynthesis) return;

    const findOptimalVoice = () => {
      const list = window.speechSynthesis.getVoices();
      const frenchVoices = list.filter((v) =>
        v.lang.toLowerCase().startsWith("fr")
      );

      if (frenchVoices.length > 0) {
        const premiumVoice =
          frenchVoices.find(
            (v) =>
              v.name.includes("Siri") ||
              v.name.includes("Premium") ||
              v.name.includes("Google") || 
              v.name.includes("Thomas") || 
              v.name.includes("Audrey")
          ) || frenchVoices[0];
        
        setSelectedVoice(premiumVoice);
      }
    };

    findOptimalVoice();
    window.speechSynthesis.onvoiceschanged = findOptimalVoice;

    return () => {
      if (window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Safe cleanup on unmount or feedback toggle
  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, [text]);

  const handleSpeak = () => {
    if (!window.speechSynthesis) return;

    if (isPaused && isPlaying) {
      window.speechSynthesis.resume();
      setIsPaused(false);
      return;
    }

    window.speechSynthesis.cancel();

    const textToRead = getCleanSpeechText(text);
    if (!textToRead) return;

    const utterance = new SpeechSynthesisUtterance(textToRead);
    
    if (selectedVoice) {
      utterance.voice = selectedVoice;
    }
    
    utterance.lang = "fr-FR";
    utterance.rate = rate;
    
    // Dynamic progress bar index
    utterance.onboundary = (event) => {
      if (event.name === "word") {
        const charIndex = event.charIndex;
        const total = textToRead.length;
        if (total > 0) {
          setProgress(Math.min(100, Math.ceil((charIndex / total) * 100)));
        }
      }
    };

    utterance.onend = () => {
      setIsPlaying(false);
      setIsPaused(false);
      setProgress(100);
      setTimeout(() => setProgress(0), 400);
    };

    utterance.onerror = (e) => {
      if (e.error !== "interrupted") {
        setIsPlaying(false);
        setIsPaused(false);
      }
    };

    utteranceRef.current = utterance;
    setIsPlaying(true);
    setIsPaused(false);
    setProgress(0);
    window.speechSynthesis.speak(utterance);
  };

  const handlePause = () => {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.pause();
    setIsPaused(true);
  };

  const handleStop = () => {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    setIsPlaying(false);
    setIsPaused(false);
    setProgress(0);
  };

  const handleTogglePlayPause = () => {
    if (isPlaying && !isPaused) {
      handlePause();
    } else {
      handleSpeak();
    }
  };

  const cycleRate = (e: React.MouseEvent) => {
    e.stopPropagation();
    const rates = [1, 1.25, 1.5];
    const currentIndex = rates.indexOf(rate);
    const nextIndex = (currentIndex + 1) % rates.length;
    const nextRate = rates[nextIndex];
    setRate(nextRate);

    if (isPlaying) {
      handleStop();
      setTimeout(() => {
        // Safe fast-restart at revised speed
        if (!window.speechSynthesis) return;
        const textToRead = getCleanSpeechText(text);
        const utterance = new SpeechSynthesisUtterance(textToRead);
        if (selectedVoice) utterance.voice = selectedVoice;
        utterance.lang = "fr-FR";
        utterance.rate = nextRate;
        utterance.onboundary = (event) => {
          if (event.name === "word") {
            const charIndex = event.charIndex;
            const total = textToRead.length;
            if (total > 0) {
              setProgress(Math.min(100, Math.ceil((charIndex / total) * 100)));
            }
          }
        };
        utterance.onend = () => {
          setIsPlaying(false);
          setIsPaused(false);
          setProgress(100);
          setTimeout(() => setProgress(0), 400);
        };
        utterance.onerror = (e) => {
          if (e.error !== "interrupted") {
            setIsPlaying(false);
            setIsPaused(false);
          }
        };
        utteranceRef.current = utterance;
        setIsPlaying(true);
        setIsPaused(false);
        setProgress(0);
        window.speechSynthesis.speak(utterance);
      }, 50);
    }
  };

  const isSupported = typeof window !== "undefined" && !!window.speechSynthesis;
  if (!isSupported) return null;

  // SVG circular progression properties
  const radius = 9;
  const strokeWidth = 1.5;
  const circumference = 2 * Math.PI * radius; // ~56.54
  const strokeDashoffset = circumference - (circumference * progress) / 100;

  return (
    <div className="inline-flex items-center" id={`audio-reader-minimal-${id}`}>
      {/* Container holding the high-end streamlined minimalist pill control */}
      <div className="flex items-center gap-2 bg-stone-100/40 hover:bg-stone-100/80 border border-stone-200/50 rounded-full h-8 px-2.5 transition-all duration-200 shadow-sm select-none whitespace-nowrap">
        
        {/* Play/Pause Button with circular progress svg wrap */}
        <button
          type="button"
          onClick={handleTogglePlayPause}
          className="relative flex items-center justify-center w-6 h-6 rounded-full text-stone-850 hover:text-stone-950 transition-colors focus:outline-none cursor-pointer shrink-0"
          title={isPlaying && !isPaused ? "Pause" : label}
        >
          {/* Custom vector circle progression */}
          <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 24 24">
            <circle
              cx="12"
              cy="12"
              r={radius}
              className="stroke-stone-200"
              strokeWidth={strokeWidth}
              fill="transparent"
            />
            <motion.circle
              cx="12"
              cy="12"
              r={radius}
              className="stroke-stone-950"
              strokeWidth={strokeWidth}
              strokeDasharray={circumference}
              animate={{ strokeDashoffset }}
              transition={{ duration: 0.1, ease: "linear" }}
              fill="transparent"
              strokeLinecap="round"
            />
          </svg>

          {/* Icon */}
          <div className="z-10 flex items-center justify-center">
            {isPlaying && !isPaused ? (
              <Pause size={8} className="fill-stone-900 stroke-[2.5]" />
            ) : (
              <Play size={8} className="ml-0.5 fill-stone-900 stroke-[2.5]" />
            )}
          </div>
        </button>

        {/* Text and sound wave indicator */}
        <button
          type="button"
          onClick={handleTogglePlayPause}
          className="flex items-center gap-1.5 focus:outline-none text-left cursor-pointer whitespace-nowrap"
        >
          <span className="text-[12px] font-medium text-stone-700 hover:text-stone-950 leading-none whitespace-nowrap">
            {isPlaying && !isPaused ? "Lecture..." : label}
          </span>

          {/* Minimal visualizer */}
          <AnimatePresence>
            {isPlaying && !isPaused && (
              <motion.div
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: "auto" }}
                exit={{ opacity: 0, width: 0 }}
                className="flex items-end gap-0.5 h-2 w-3 ml-0.5"
              >
                {[1, 2, 3].map((bar) => (
                  <motion.span
                    key={bar}
                    className="w-[1.5px] bg-stone-950 rounded-full origin-bottom"
                    animate={{
                      height: ["2px", "8px", "2px"],
                    }}
                    transition={{
                      duration: 0.5 + bar * 0.1,
                      repeat: Infinity,
                      ease: "easeInOut",
                    }}
                  />
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </button>

        {/* Self-contained Speed Adjuster pill (Only appears if playing, or is extremely small) */}
        <AnimatePresence>
          {isPlaying && (
            <motion.button
              type="button"
              initial={{ scale: 0.8, opacity: 0, width: 0 }}
              animate={{ scale: 1, opacity: 1, width: "auto" }}
              exit={{ scale: 0.8, opacity: 0, width: 0 }}
              onClick={cycleRate}
              className="ml-1 pl-1.5 border-l border-stone-300 text-[10px] font-black text-stone-500 hover:text-stone-900 transition-colors uppercase select-none focus:outline-none cursor-pointer leading-none"
              title="Vitesse de lecture"
            >
              x{rate}
            </motion.button>
          )}
        </AnimatePresence>

        {/* Stop button (Compact design element) */}
        <AnimatePresence>
          {isPlaying && (
            <motion.button
              type="button"
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0, opacity: 0 }}
              onClick={(e) => {
                e.stopPropagation();
                handleStop();
              }}
              className="text-[9px] font-bold text-stone-400 hover:text-stone-700 transition-colors cursor-pointer pl-1"
              title="Arrêter"
            >
              Arrêt
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
