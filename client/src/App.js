import React from "react";
import "./global.css";
import "@bruceblay/materia-ui-css/mako.css";
import "./styles/materia-theme.css";
import { createBrowserRouter, RouterProvider, Routes, Route } from "react-router-dom";
import Navbar from "./components/navbar";
import SetAdmin from "./pages/setAdmin";
import QuestionWriter from "./pages/questionWriter";
import QuestionEditor from "./pages/questionEditor";
import AllQuestions from "./components/TabsAllQuestions";
import Packetizing from "./components/packetizingView";
import { ToastContainer } from "react-toastify";
import 'react-toastify/dist/ReactToastify.css'
import Home from "./pages/home";
import SetOverview from "./pages/setOverview";
import Login from "./pages/login";
import Signup from "./pages/signup";
import ProtectedRoute from "./components/ProtectedRoute";
import SetAccessGuard from "./components/SetAccessGuard";
import EditorOnly from "./components/EditorOnly";
import ImportQuestions from "./pages/importQuestions";

function NoMatch() {
  return (
    <div style={{ padding: 20 }}>
      <h2>404: Page Not Found</h2>
      <p>There's nothing at this address. <a href="/">Back to your sets</a></p>
    </div>
  );
}

function TournamentLayout() {
  return (
    <div className="flex w-full">
      <Navbar />
      <div className="flex-auto overflow-x-auto py-4 px-8 bg-page">
        <Routes>
          <Route path="editor" element={<QuestionWriter />} />
          <Route path="editor/:questionId" element={<QuestionEditor />} />
          <Route path="all-questions" element={<AllQuestions />} />
          <Route path="import" element={<ImportQuestions />} />
          <Route path="set-admin" element={<EditorOnly><SetAdmin /></EditorOnly>} />
          <Route path="packetizing" element={<Packetizing />} />
          <Route path="set-overview" element={<SetOverview />} />
          <Route path="*" element={<NoMatch />} />
        </Routes>
      </div>
    </div>
  );
}

function AppRoutes() {
  return (
    <>
      <ToastContainer />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/" element={<ProtectedRoute><Home /></ProtectedRoute>} />
        <Route path="/tournament/:tournamentId/*" element={<ProtectedRoute><SetAccessGuard><TournamentLayout /></SetAccessGuard></ProtectedRoute>} />
        <Route path="*" element={<NoMatch />} />
      </Routes>
    </>
  );
}

// A "data router" is what lets pages block navigation (see lib/unsaved).
const router = createBrowserRouter([{ path: "*", element: <AppRoutes /> }]);

function App() {
  return (
    <>
      <style>
        @import
        url('https://fonts.googleapis.com/css2?family=Geologica:wght,SHRP@100,0;300,0;400,100;700,0&display=swap');
      </style>
      <RouterProvider router={router} />
    </>
  );
}

export default App;
