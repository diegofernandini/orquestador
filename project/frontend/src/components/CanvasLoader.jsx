import React, { useEffect, useRef } from 'react';
import './CanvasLoader.css';

export default function CanvasLoader({ message = "Escribiendo contenido..." }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const CONFIG = {
      backgroundColor: '#161b22',
      textColor: '#c9d1d9',
      barBackgroundColor: '#21262d',
      barFillColor: '#58a6ff',
      maxProgress: 100
    };

    let currentProgress = 0;
    let animationFrameId = null;

    function drawBackground() {
      ctx.fillStyle = CONFIG.backgroundColor;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    function drawMessageText() {
      ctx.fillStyle = CONFIG.textColor;
      ctx.font = "bold 20px -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(message, canvas.width / 2, (canvas.height / 2) - 40);
      
      ctx.font = "14px monospace";
      ctx.fillStyle = CONFIG.barFillColor;
      ctx.fillText(`${Math.floor(currentProgress)}%`, canvas.width / 2, (canvas.height / 2) - 15);
    }

    function drawProgressBar() {
      const barWidth = 400;
      const barHeight = 12;
      const x = (canvas.width - barWidth) / 2;
      const y = canvas.height / 2;
      const radius = 6;

      ctx.fillStyle = CONFIG.barBackgroundColor;
      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barHeight, radius);
      ctx.fill();

      if (currentProgress > 0.5) {
        const fillWidth = (currentProgress / CONFIG.maxProgress) * barWidth;
        ctx.shadowColor = CONFIG.barFillColor;
        ctx.shadowBlur = 10;
        ctx.fillStyle = CONFIG.barFillColor;
        ctx.beginPath();
        ctx.roundRect(x, y, fillWidth, barHeight, radius);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    }

    function animate() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Carga asintótica progresiva (se acerca a 100% lentamente para representar espera)
      if (currentProgress < 99.5) {
        currentProgress += (100 - currentProgress) * 0.008; 
      }

      drawBackground();
      drawMessageText();
      drawProgressBar();

      animationFrameId = requestAnimationFrame(animate);
    }

    animate();

    return () => {
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
      }
    };
  }, [message]);

  return (
    <div className="canvas-loader-overlay">
      <canvas ref={canvasRef} width={600} height={400} className="canvas-loader-element" />
    </div>
  );
}
